import type { AdventureMasterApi } from '../services/api';
import { ApiError } from '../services/apiError';
import { isDomainError, fail } from '@/core/errors';
import { checkIdempotency, idempotencyFingerprint } from '@/core/idempotency';
import * as playthroughs from '@/core/playthrough';
import type { DomainContext, PlaythroughRecord } from '@/core/playthrough';
import { adventurePatchSchema, decisionRequestSchema, parseAdventureConfig, parseOrFail, partySchema } from '@/core/schemas';
import type { Adventure, AdventureConfig, GenerationJob, StoryEntry } from '@/core/types';
import { adventureSummary, playthroughView, storyEntries } from '@/core/views';
import { createDragonAdventure, DEFAULT_CONFIG, DEMO_ADVENTURE_ID } from '@/shared/scripted/dragonAdventure';
import { scriptedScene } from '@/shared/scripted/scriptedScene';
import { consumeAiFailure, loadMockSettings } from './mockSettings';
import { createOathAdventure, OATH_ADVENTURE_ID } from '@/shared/scripted/oathAdventure';

// In-browser implementation of the REST contract on top of the shared domain core (src/core).
// The core owns every rule; this file only adds storage (localStorage) and a simulated AI:
// each generation request gets a timestamp (readyAt) that is resolved on the next read, so a
// reload in the middle of a generation still completes correctly.

const DB_KEY = 'am.mockDb.v2';
const NETWORK_DELAY_MS = 120;
const SKELETON_STEPS = 5;
const MIN_SKELETON_MS = 2500;

interface JobRecord {
  id: string;
  config: AdventureConfig;
  startedAt: number;
  durationMs: number;
  fail: boolean;
  cancelled: boolean;
  adventureId?: string;
}

/** Simulated AI work for one generation request. */
interface AiTimer {
  readyAt: number;
  fail: boolean;
}

interface MockDb {
  adventures: Adventure[];
  jobs: JobRecord[];
  playthroughs: PlaythroughRecord[];
  /** Generation request id -> simulated AI timing. */
  aiTimers: Record<string, AiTimer>;
  /** `${scope}:${key}` -> payload fingerprint. */
  idempotency: Record<string, string>;
}

const ctx: DomainContext = { newId: () => crypto.randomUUID(), now: () => Date.now() };

// ---------------------------------------------------------------- persistence

function seedDb(): MockDb {
  return {
    adventures: [createDragonAdventure(DEFAULT_CONFIG, DEMO_ADVENTURE_ID), createOathAdventure()],
    jobs: [],
    playthroughs: [],
    aiTimers: {},
    idempotency: {},
  };
}

/** Adds seeded adventures that are missing from a DB saved by an older version of the mock. */
function withSeedAdventures(db: MockDb): MockDb {
  if (!db.adventures.some((adventure) => adventure.id === OATH_ADVENTURE_ID)) db.adventures.push(createOathAdventure());
  return db;
}

function loadDb(): MockDb {
  const raw = localStorage.getItem(DB_KEY);
  if (raw) {
    try {
      return withSeedAdventures(JSON.parse(raw) as MockDb);
    } catch {
      // Corrupt mock data: start over with the seed.
    }
  }
  return seedDb();
}

function saveDb(db: MockDb): void {
  localStorage.setItem(DB_KEY, JSON.stringify(db));
}

export function resetMockDb(): void {
  localStorage.removeItem(DB_KEY);
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Runs an operation against the mock DB. The DB is only saved if the operation does not throw.
 * Domain errors are converted to the ApiError the UI expects from every API implementation.
 */
async function call<T>(operation: (db: MockDb) => T): Promise<T> {
  await sleep(NETWORK_DELAY_MS);
  const db = loadDb();
  try {
    const result = operation(db);
    saveDb(db);
    return structuredClone(result);
  } catch (error) {
    if (isDomainError(error)) throw new ApiError(error.code, error.message, error.status);
    throw error;
  }
}

/** Returns true when the request was already processed with this key (the caller then just returns the current state). */
function isReplay(db: MockDb, scope: string, key: string, payload: unknown): boolean {
  const scopedKey = `${scope}:${key}`;
  const fingerprint = idempotencyFingerprint(payload ?? null);
  if (checkIdempotency(db.idempotency[scopedKey], fingerprint) === 'REPLAY') return true;
  db.idempotency[scopedKey] = fingerprint;
  return false;
}

// ---------------------------------------------------------------- lookups and AI simulation

function findAdventure(db: MockDb, id: string): Adventure {
  return db.adventures.find((adventure) => adventure.id === id) ?? fail('ADVENTURE_NOT_FOUND', `Adventure ${id} not found`, 404);
}

function findPlaythrough(db: MockDb, id: string): PlaythroughRecord {
  const index = db.playthroughs.findIndex((entry) => entry.id === id);
  if (index < 0) fail('PLAYTHROUGH_NOT_FOUND', `Playthrough ${id} not found`, 404);
  resolvePending(db, index);
  return db.playthroughs[index];
}

/** Stores a transition result and starts a simulated AI call for a newly requested generation. */
function save(db: MockDb, before: PlaythroughRecord, after: PlaythroughRecord): PlaythroughRecord {
  const index = db.playthroughs.findIndex((entry) => entry.id === after.id);
  if (index >= 0) db.playthroughs[index] = after;
  else db.playthroughs.push(after);
  if (before.pending?.id && before.pending.id !== after.pending?.id) delete db.aiTimers[before.pending.id];
  if (after.pending && after.turnState === 'GENERATING' && after.pending.id !== before.pending?.id) {
    db.aiTimers[after.pending.id] = { readyAt: Date.now() + loadMockSettings().aiLatencyMs, fail: consumeAiFailure() };
  }
  return after;
}

/** Completes a finished simulated AI call, either with a new node or as a FAILED turn. */
function resolvePending(db: MockDb, index: number): void {
  const pt = db.playthroughs[index];
  const request = pt.pending;
  if (!request || pt.turnState !== 'GENERATING') return;
  const timer = db.aiTimers[request.id];
  if (!timer || Date.now() < timer.readyAt) return;

  delete db.aiTimers[request.id];
  db.playthroughs[index] = timer.fail
    ? playthroughs.failGeneration(ctx, pt, request.id, 'AI_UNAVAILABLE')
    : playthroughs.completeGeneration(ctx, pt, request.id, scriptedScene(findAdventure(db, pt.adventureId), pt, request));
}

/** Applies an idempotent transition to a playthrough and returns the resulting view. */
function mutate(
  db: MockDb,
  id: string,
  scope: string,
  key: string,
  payload: unknown,
  transition: (pt: PlaythroughRecord, adventure: Adventure) => PlaythroughRecord,
) {
  const pt = findPlaythrough(db, id);
  const adventure = findAdventure(db, pt.adventureId);
  const result = isReplay(db, `${scope}:${id}`, key, payload) ? pt : save(db, pt, transition(pt, adventure));
  return playthroughView(adventure, result);
}

// ---------------------------------------------------------------- API

export const mockApi: AdventureMasterApi = {
  health: () =>
    call(() => ({
      backend: 'UP' as const,
      ai: loadMockSettings().aiOnline ? ('UP' as const) : ('DOWN' as const),
      model: 'mock-llm',
      mock: true,
    })),

  listModels: () => call(() => ['mock-llm']),

  // The mock has no server to protect.
  login: () => call(() => undefined),

  generateAdventure: (input) =>
    call((db) => {
      const config = parseAdventureConfig(input);
      const job: JobRecord = {
        id: crypto.randomUUID(),
        config,
        startedAt: Date.now(),
        durationMs: Math.max(MIN_SKELETON_MS, loadMockSettings().aiLatencyMs * 3),
        fail: consumeAiFailure(),
        cancelled: false,
      };
      db.jobs.push(job);
      return { jobId: job.id };
    }),

  getGenerationJob: (jobId) =>
    call((db): GenerationJob => {
      const job = db.jobs.find((entry) => entry.id === jobId) ?? fail('VALIDATION_FAILED', 'Unknown job', 404);
      const base = { id: job.id, totalSteps: SKELETON_STEPS };
      if (job.cancelled) return { ...base, status: 'CANCELLED', step: 0 };

      const elapsed = Date.now() - job.startedAt;
      if (elapsed < job.durationMs) {
        return { ...base, status: 'RUNNING', step: Math.min(SKELETON_STEPS, Math.floor((elapsed / job.durationMs) * SKELETON_STEPS) + 1) };
      }
      if (job.fail) return { ...base, status: 'FAILED', step: SKELETON_STEPS, error: 'AI_UNAVAILABLE' };
      if (!job.adventureId) {
        const adventure = createDragonAdventure(job.config);
        db.adventures.unshift(adventure);
        job.adventureId = adventure.id;
      }
      return { ...base, status: 'COMPLETE', step: SKELETON_STEPS, adventureId: job.adventureId };
    }),

  cancelGenerationJob: (jobId) =>
    call((db) => {
      const job = db.jobs.find((entry) => entry.id === jobId);
      if (job && !job.adventureId) job.cancelled = true;
    }),

  listAdventures: () => call((db) => db.adventures.map(adventureSummary)),

  getAdventure: (id) => call((db) => findAdventure(db, id)),

  updateAdventure: (id, input) =>
    call((db) => {
      const patch = parseOrFail(adventurePatchSchema, input, 'adventure patch');
      const adventure = findAdventure(db, id);
      Object.assign(adventure, structuredClone(patch), { updatedAt: Date.now() });
      return adventure;
    }),

  createPlaythrough: (adventureId) =>
    call((db) => {
      const adventure = findAdventure(db, adventureId);
      const created = playthroughs.createPlaythrough(ctx, adventureId, db.playthroughs);
      db.playthroughs.push(created);
      return playthroughView(adventure, created);
    }),

  getCurrentPlaythrough: () =>
    call((db) => {
      const index = db.playthroughs.findIndex(playthroughs.isInProgress);
      if (index < 0) return null;
      resolvePending(db, index);
      const current = db.playthroughs[index];
      return playthroughView(findAdventure(db, current.adventureId), current);
    }),

  getPlaythrough: (id) =>
    call((db) => {
      const pt = findPlaythrough(db, id);
      return playthroughView(findAdventure(db, pt.adventureId), pt);
    }),

  setParty: (id, input, key) =>
    call((db) => {
      const party = parseOrFail(partySchema, input, 'party');
      return mutate(db, id, 'party', key, party, (pt, adventure) => playthroughs.setParty(ctx, pt, adventure, party));
    }),

  startPlaythrough: (id, key) => call((db) => mutate(db, id, 'start', key, null, (pt) => playthroughs.startPlaythrough(ctx, pt))),

  submitDecision: (id, input, key) =>
    call((db) => {
      const request = parseOrFail(decisionRequestSchema, input, 'decision');
      return mutate(db, id, 'decision', key, request, (pt) => playthroughs.submitDecision(ctx, pt, request));
    }),

  undo: (id, key) => call((db) => mutate(db, id, 'undo', key, null, (pt) => playthroughs.undo(ctx, pt))),

  regenerate: (id, key) => call((db) => mutate(db, id, 'regenerate', key, null, (pt) => playthroughs.regenerate(ctx, pt))),

  retry: (id, key) => call((db) => mutate(db, id, 'retry', key, null, (pt) => playthroughs.retry(ctx, pt))),

  abandon: (id, key) => call((db) => mutate(db, id, 'abandon', key, null, (pt) => playthroughs.abandon(ctx, pt))),

  getStory: (id) =>
    call((db): StoryEntry[] => {
      const pt = findPlaythrough(db, id);
      return storyEntries(findAdventure(db, pt.adventureId), pt);
    }),
};
