import { z } from 'zod';
import { fail } from '@/core/errors';
import * as playthroughs from '@/core/playthrough';
import type { DomainContext, PlaythroughRecord } from '@/core/playthrough';
import { decisionRequestSchema, parseOrFail, partySchema } from '@/core/schemas';
import type { Adventure, PlaythroughView, StoryEntry } from '@/core/types';
import { playthroughView, storyEntries } from '@/core/views';
import { StaleRecordError, type Repositories, type Versioned } from '../db';
import { isWellFormedId } from '../http/request';
import { handOver, type Generation } from './generation';

// Playthrough use cases. Each mutation: claim the Idempotency-Key, read, apply the pure core
// transition, save with optimistic locking (re-reading on a concurrent write), and finally hand a
// new generation request to the Generation. A replayed key returns the current state, as in the mock.

const createBodySchema = z.strictObject({ adventureId: z.string().min(1).max(64) });
const partyBodySchema = z.strictObject({ members: partySchema });
/** Action routes take no parameters; the client sends `{}`. */
const emptyBodySchema = z.strictObject({}).optional();

const MAX_WRITE_ATTEMPTS = 3;

export type PlaythroughAction = 'party' | 'start' | 'decision' | 'undo' | 'regenerate' | 'retry' | 'abandon';

export interface PlaythroughService {
  createPlaythrough(body: unknown): Promise<PlaythroughView>;
  /** Fails with PLAYTHROUGH_NOT_FOUND (404) when nothing is in progress; the client maps that to null. */
  getCurrentPlaythrough(): Promise<PlaythroughView>;
  getPlaythrough(id: string): Promise<PlaythroughView>;
  getStory(id: string): Promise<StoryEntry[]>;
  setParty(id: string, body: unknown, key: string): Promise<PlaythroughView>;
  start(id: string, body: unknown, key: string): Promise<PlaythroughView>;
  submitDecision(id: string, body: unknown, key: string): Promise<PlaythroughView>;
  undo(id: string, body: unknown, key: string): Promise<PlaythroughView>;
  regenerate(id: string, body: unknown, key: string): Promise<PlaythroughView>;
  retry(id: string, body: unknown, key: string): Promise<PlaythroughView>;
  abandon(id: string, body: unknown, key: string): Promise<PlaythroughView>;
}

export function createPlaythroughService(repos: Repositories, generation: Generation, ctx: DomainContext): PlaythroughService {
  const notFound = (id: string): never => fail('PLAYTHROUGH_NOT_FOUND', `Playthrough ${id} not found`, 404);

  const load = async (id: string): Promise<{ current: Versioned<PlaythroughRecord>; adventure: Adventure }> => {
    const current = (isWellFormedId(id) ? await repos.playthroughs.findById(id) : null) ?? notFound(id);
    return { current, adventure: await repos.adventures.get(current.record.adventureId) };
  };

  /** Reads, transitions and saves, retrying when another request wrote in between. */
  async function applyTransition(
    id: string,
    transition: (pt: PlaythroughRecord, adventure: Adventure) => PlaythroughRecord,
  ): Promise<{ before: PlaythroughRecord; after: PlaythroughRecord; adventure: Adventure }> {
    for (let attempt = 1; ; attempt += 1) {
      const { current, adventure } = await load(id);
      const after = transition(current.record, adventure);
      try {
        await repos.playthroughs.update(after, current.version);
        return { before: current.record, after, adventure };
      } catch (error) {
        if (!(error instanceof StaleRecordError)) throw error;
        if (attempt === MAX_WRITE_ATTEMPTS) fail('INVALID_TURN_STATE', 'The playthrough is being changed by another request', 409);
      }
    }
  }

  async function mutate(
    id: string,
    action: PlaythroughAction,
    key: string,
    payload: unknown,
    transition: (pt: PlaythroughRecord, adventure: Adventure) => PlaythroughRecord,
  ): Promise<PlaythroughView> {
    await load(id); // 404 before the key is claimed
    const scope = `playthrough:${id}:${action}`;
    if ((await repos.idempotency.claim(scope, key, payload ?? null, ctx.now())) === 'REPLAY') {
      const { current, adventure } = await load(id);
      return playthroughView(adventure, current.record);
    }

    let result: Awaited<ReturnType<typeof applyTransition>>;
    try {
      result = await applyTransition(id, transition);
    } catch (error) {
      // Nothing was stored, so the client may retry with the same key.
      await repos.idempotency.release(scope, key);
      throw error;
    }

    const { before, after, adventure } = result;
    if (after.turnState === 'GENERATING' && after.pending && after.pending.id !== before.pending?.id) {
      await handOver(() => generation.enqueueScene(after.id, (after.pending as playthroughs.GenerationRequest).id));
    }
    return playthroughView(adventure, after);
  }

  const noBody = (body: unknown) => {
    parseOrFail(emptyBodySchema, body, 'request body');
    return null;
  };

  return {
    async createPlaythrough(body) {
      const { adventureId } = parseOrFail(createBodySchema, body, 'playthrough');
      if (!isWellFormedId(adventureId)) fail('ADVENTURE_NOT_FOUND', `Adventure ${adventureId} not found`, 404);
      const adventure = await repos.adventures.get(adventureId);
      const inProgress = await repos.playthroughs.findInProgress();
      const created = playthroughs.createPlaythrough(ctx, adventureId, inProgress ? [inProgress.record] : []);
      // The unique index still rejects a second one if another request inserted in between.
      await repos.playthroughs.insert(created);
      return playthroughView(adventure, created);
    },

    async getCurrentPlaythrough() {
      const current = (await repos.playthroughs.findInProgress()) ?? fail('PLAYTHROUGH_NOT_FOUND', 'No playthrough in progress', 404);
      return playthroughView(await repos.adventures.get(current.record.adventureId), current.record);
    },

    async getPlaythrough(id) {
      const { current, adventure } = await load(id);
      return playthroughView(adventure, current.record);
    },

    async getStory(id) {
      const { current, adventure } = await load(id);
      return storyEntries(adventure, current.record);
    },

    async setParty(id, body, key) {
      const { members } = parseOrFail(partyBodySchema, body, 'party');
      return mutate(id, 'party', key, members, (pt, adventure) => playthroughs.setParty(ctx, pt, adventure, members));
    },

    start: async (id, body, key) => mutate(id, 'start', key, noBody(body), (pt) => playthroughs.startPlaythrough(ctx, pt)),

    async submitDecision(id, body, key) {
      const request = parseOrFail(decisionRequestSchema, body, 'decision');
      return mutate(id, 'decision', key, request, (pt) => playthroughs.submitDecision(ctx, pt, request));
    },

    undo: async (id, body, key) => mutate(id, 'undo', key, noBody(body), (pt) => playthroughs.undo(ctx, pt)),
    regenerate: async (id, body, key) => mutate(id, 'regenerate', key, noBody(body), (pt) => playthroughs.regenerate(ctx, pt)),
    retry: async (id, body, key) => mutate(id, 'retry', key, noBody(body), (pt) => playthroughs.retry(ctx, pt)),
    abandon: async (id, body, key) => mutate(id, 'abandon', key, noBody(body), (pt) => playthroughs.abandon(ctx, pt)),
  };
}
