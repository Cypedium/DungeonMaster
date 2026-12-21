import type { Db, MongoClient } from 'mongodb';
import { completeGeneration, type NewStoryNode, type PlaythroughRecord } from '@/core/playthrough';
import { adventure, config, testContext } from '@/core/__tests__/fixtures';
import { createRepositories, StaleRecordError, type Repositories } from '../../db';
import { clearCollections, describeWithMongo, openTestDb } from '../../__tests__/mongoTestDb';
import { createUnavailableGeneration, failSceneRequest, type Generation } from '../generation';
import { createServices, type Services } from '../index';

// The services against MongoDB, with a scripted Generation standing in for the AI (step 5 adds the real one).

jest.setTimeout(30_000);

const party = { members: [{ seat: 1, playerName: 'Ada', characterOptionId: 'knight', characterName: 'Sir Ada' }] };

/** SCENE (talk | paddle with a check) -> COMBAT -> ENDING, chosen by the number of live nodes. */
function scriptedNode(pt: PlaythroughRecord): NewStoryNode {
  const live = pt.nodes.filter((node) => !node.undone).length;
  if (live === 0) {
    return {
      type: 'SCENE',
      keySceneId: 'ks1',
      text: `Ni står vid sjön (variant ${pt.pending?.variant ?? 0}).`,
      choices: [
        { id: 'talk', label: 'Prata med jätten' },
        { id: 'paddle', label: 'Paddla förbi', check: { who: 'Den som ror', ability: 'Styrka', difficulty: 'NORMAL' } },
      ],
      storyChanges: [{ op: 'SET_NPC_ATTITUDE', npcId: 'giant', attitude: 'WARY' }],
    };
  }
  if (live === 1) return { type: 'COMBAT', keySceneId: 'ks2', text: 'Jätten anfaller!', choices: [], storyChanges: [] };
  return { type: 'ENDING', keySceneId: 'ks3', text: 'Draken är besegrad.', choices: [], storyChanges: [] };
}

/** Completes every scene request at once, or fails it while `failing` is set. */
function scriptedGeneration(repos: Repositories, ctx: ReturnType<typeof testContext>) {
  const state = { failing: false, skeletons: [] as string[] };
  const generation: Generation = {
    status: async () => ({ ai: 'UP', model: 'scripted' }),
    listModels: async () => ['scripted'],
    async enqueueScene(id, requestId) {
      if (state.failing) return failSceneRequest(repos, ctx, id, requestId, 'AI_TIMEOUT');
      const current = await repos.playthroughs.get(id);
      await repos.playthroughs.update(completeGeneration(ctx, current.record, requestId, scriptedNode(current.record)), current.version);
    },
    async enqueueSkeleton(jobId) {
      state.skeletons.push(jobId); // left RUNNING, so it can be cancelled
    },
  };
  return { generation, state };
}

describeWithMongo('services', () => {
  let client: MongoClient;
  let db: Db;
  let repos: Repositories;
  let ctx: ReturnType<typeof testContext>;
  let scripted: ReturnType<typeof scriptedGeneration>;
  let services: Services;
  let keyCounter = 0;
  const key = () => `test-key-${String(++keyCounter).padStart(4, '0')}`;

  beforeAll(async () => {
    ({ client, db } = await openTestDb('am_services'));
    repos = createRepositories(db);
  });

  beforeEach(async () => {
    await clearCollections(db);
    ctx = testContext();
    scripted = scriptedGeneration(repos, ctx);
    services = createServices(repos, scripted.generation, ctx);
    await repos.adventures.insert(adventure());
  });

  afterAll(async () => {
    await db?.dropDatabase();
    await client?.close();
  });

  async function startedPlaythrough() {
    const created = await services.playthroughs.createPlaythrough({ adventureId: 'adv' });
    await services.playthroughs.setParty(created.id, party, key());
    await services.playthroughs.start(created.id, {}, key());
    return services.playthroughs.getPlaythrough(created.id);
  }

  describe('playthroughs', () => {
    it('plays a whole adventure: check, undo, regenerate, combat and ending', async () => {
      const opening = await startedPlaythrough();
      expect(opening).toMatchObject({ status: 'ACTIVE', turnState: 'AWAITING_DECISION', canUndo: false, canRegenerate: true });
      const id = opening.id;
      const firstNode = opening.currentNode!;
      expect(firstNode.choices.map((choice) => choice.id)).toEqual(['talk', 'paddle']);

      // A choice with a check waits for the physical roll.
      const awaitingCheck = await services.playthroughs.submitDecision(id, { nodeId: firstNode.id, choiceId: 'paddle' }, key());
      expect(awaitingCheck).toMatchObject({ turnState: 'AWAITING_CHECK', pendingCheck: { ability: 'Styrka' } });

      const afterCheck = await services.playthroughs.submitDecision(id, { nodeId: firstNode.id, checkResult: 'SUCCESS' }, key());
      expect(afterCheck.turnState).toBe('GENERATING');
      expect((await services.playthroughs.getPlaythrough(id)).currentNode?.type).toBe('COMBAT');

      // Undo removes the whole decision (choice and roll) and the combat node.
      const undone = await services.playthroughs.undo(id, {}, key());
      expect(undone).toMatchObject({ turnState: 'AWAITING_DECISION', currentNode: { id: firstNode.id } });

      await services.playthroughs.regenerate(id, {}, key());
      const regenerated = await services.playthroughs.getPlaythrough(id);
      expect(regenerated.currentNode?.id).not.toBe(firstNode.id);
      expect(regenerated.currentNode?.text).toContain('variant 1');

      await services.playthroughs.submitDecision(id, { nodeId: regenerated.currentNode!.id, choiceId: 'talk' }, key());
      const combat = await services.playthroughs.getPlaythrough(id);
      await services.playthroughs.submitDecision(id, { nodeId: combat.currentNode!.id, combatResult: 'WON' }, key());

      const finished = await services.playthroughs.getPlaythrough(id);
      expect(finished).toMatchObject({ status: 'FINISHED', currentNode: { type: 'ENDING' } });
      await expect(services.playthroughs.getCurrentPlaythrough()).rejects.toMatchObject({ code: 'PLAYTHROUGH_NOT_FOUND', status: 404 });

      const story = await services.playthroughs.getStory(id);
      expect(story.map((entry) => entry.node.type)).toEqual(['SCENE', 'COMBAT', 'ENDING']);
      expect(story[0].decision).toMatchObject({ choiceId: 'talk', choiceLabel: 'Prata med jätten' });
    });

    it('replays a repeated Idempotency-Key and rejects it with another payload', async () => {
      const { id, currentNode } = await startedPlaythrough();
      const request = { nodeId: currentNode!.id, choiceId: 'paddle' };
      const sameKey = key();

      await services.playthroughs.submitDecision(id, request, sameKey);
      const replay = await services.playthroughs.submitDecision(id, request, sameKey);
      expect(replay.turnState).toBe('AWAITING_CHECK');
      expect((await repos.playthroughs.get(id)).record.decisions).toHaveLength(1);

      await expect(services.playthroughs.submitDecision(id, { ...request, choiceId: 'talk' }, sameKey)).rejects.toMatchObject({
        code: 'IDEMPOTENCY_CONFLICT',
      });
    });

    it('releases the key when the transition fails, so the client can retry with it', async () => {
      const { id, currentNode } = await startedPlaythrough();
      const retryKey = key();
      await expect(services.playthroughs.undo(id, {}, retryKey)).rejects.toMatchObject({ code: 'NOTHING_TO_UNDO' });

      await services.playthroughs.submitDecision(id, { nodeId: currentNode!.id, choiceId: 'paddle' }, key());
      // Had the key stayed claimed, this would be a replay that returns AWAITING_CHECK without undoing.
      await expect(services.playthroughs.undo(id, undefined, retryKey)).resolves.toMatchObject({ turnState: 'AWAITING_DECISION' });
      expect((await repos.playthroughs.get(id)).record.decisions.every((decision) => decision.undone)).toBe(true);
    });

    it('allows only one playthrough in progress and validates input', async () => {
      const { id } = await startedPlaythrough();
      await expect(services.playthroughs.createPlaythrough({ adventureId: 'adv' })).rejects.toMatchObject({ code: 'PLAYTHROUGH_ACTIVE' });
      await expect(services.playthroughs.createPlaythrough({ adventureId: 'missing' })).rejects.toMatchObject({ code: 'ADVENTURE_NOT_FOUND' });
      await expect(services.playthroughs.createPlaythrough({ adventureId: '$ne' })).rejects.toMatchObject({ code: 'ADVENTURE_NOT_FOUND' });
      await expect(services.playthroughs.createPlaythrough({ adventureId: 'adv', extra: 1 })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
      await expect(services.playthroughs.start(id, { force: true }, key())).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
      await expect(services.playthroughs.setParty(id, party.members, key())).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
      await expect(services.playthroughs.getPlaythrough('missing')).rejects.toMatchObject({ code: 'PLAYTHROUGH_NOT_FOUND' });
      await expect(services.playthroughs.getStory('bad id!')).rejects.toMatchObject({ code: 'PLAYTHROUGH_NOT_FOUND' });
      await expect(services.playthroughs.undo('missing', {}, key())).rejects.toMatchObject({ code: 'PLAYTHROUGH_NOT_FOUND' });
      expect((await services.playthroughs.getCurrentPlaythrough()).id).toBe(id);
    });

    it('surfaces an AI failure as FAILED and recovers through retry', async () => {
      scripted.state.failing = true;
      const failed = await startedPlaythrough();
      expect(failed).toMatchObject({ turnState: 'FAILED', failureReason: 'AI_TIMEOUT' });

      scripted.state.failing = false;
      expect((await services.playthroughs.retry(failed.id, {}, key())).turnState).toBe('GENERATING');
      expect((await services.playthroughs.getPlaythrough(failed.id)).turnState).toBe('AWAITING_DECISION');
    });

    it('re-reads and re-applies after a concurrent write, and gives up after three', async () => {
      const { id, currentNode } = await startedPlaythrough();
      const update = repos.playthroughs.update.bind(repos.playthroughs);
      const staleOnce = jest.spyOn(repos.playthroughs, 'update').mockImplementationOnce(async () => {
        throw new StaleRecordError(id);
      });
      await expect(services.playthroughs.submitDecision(id, { nodeId: currentNode!.id, choiceId: 'paddle' }, key())).resolves.toMatchObject({
        turnState: 'AWAITING_CHECK',
      });
      expect(staleOnce).toHaveBeenCalledTimes(2);

      staleOnce.mockImplementation(async () => {
        throw new StaleRecordError(id);
      });
      await expect(services.playthroughs.abandon(id, {}, key())).rejects.toMatchObject({ code: 'INVALID_TURN_STATE' });
      staleOnce.mockImplementation(update);
    });

    it('keeps the saved state when handing over to the generation fails', async () => {
      const log = jest.spyOn(console, 'error').mockImplementation(() => undefined);
      const broken: Generation = { ...scripted.generation, enqueueScene: async () => Promise.reject(new Error('queue down')) };
      const brokenServices = createServices(repos, broken, ctx);
      const created = await brokenServices.playthroughs.createPlaythrough({ adventureId: 'adv' });
      await brokenServices.playthroughs.setParty(created.id, party, key());
      await expect(brokenServices.playthroughs.start(created.id, {}, key())).resolves.toMatchObject({ turnState: 'GENERATING' });
      expect(log).toHaveBeenCalledWith(expect.stringContaining('queue down'));
      log.mockRestore();
    });
  });

  describe('adventures and generation jobs', () => {
    it('reports health and models from the generation', async () => {
      await expect(services.adventures.health()).resolves.toEqual({ backend: 'UP', ai: 'UP', model: 'scripted', mock: false });
      await expect(services.adventures.listModels()).resolves.toEqual(['scripted']);
    });

    it('lists, reads and patches adventures', async () => {
      expect(await services.adventures.listAdventures()).toEqual([expect.objectContaining({ id: 'adv', keySceneCount: 3 })]);
      expect((await services.adventures.getAdventure('adv')).title).toBe('Testäventyret');

      ctx.tick(500);
      const patched = await services.adventures.updateAdventure('adv', { title: 'Nytt namn' });
      expect(patched).toMatchObject({ title: 'Nytt namn', updatedAt: 1500, hook: 'Krok' });
      expect((await repos.adventures.get('adv')).title).toBe('Nytt namn');

      await expect(services.adventures.updateAdventure('adv', { schemaVersion: 9 })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
      await expect(services.adventures.getAdventure('missing')).rejects.toMatchObject({ code: 'ADVENTURE_NOT_FOUND' });
      await expect(services.adventures.updateAdventure('../x', { title: 'x' })).rejects.toMatchObject({ code: 'ADVENTURE_NOT_FOUND' });
    });

    it('starts, reports and cancels a skeleton job', async () => {
      const { jobId } = await services.adventures.generateAdventure(config({ keySceneCount: 20 }));
      expect(scripted.state.skeletons).toEqual([jobId]);
      expect(await services.adventures.getGenerationJob(jobId)).toEqual({ id: jobId, status: 'RUNNING', step: 1, totalSteps: 5 });

      await services.adventures.cancelGenerationJob(jobId);
      expect((await services.adventures.getGenerationJob(jobId)).status).toBe('CANCELLED');
      await services.adventures.cancelGenerationJob(jobId); // no-op once finished

      await expect(services.adventures.getGenerationJob('missing')).rejects.toMatchObject({ status: 404 });
      await expect(services.adventures.cancelGenerationJob('missing')).rejects.toMatchObject({ status: 404 });
      await expect(services.adventures.generateAdventure(config({ keySceneCount: 41 }))).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
      await expect(services.adventures.generateAdventure(config({ excludedTags: ['dragons'] }))).rejects.toMatchObject({
        code: 'CONFIG_CONFLICT',
      });
    });
  });

  describe('without an AI provider', () => {
    it('fails scene requests and skeleton jobs with AI_UNAVAILABLE', async () => {
      const unavailable = createServices(repos, createUnavailableGeneration(repos, ctx), ctx);
      await expect(unavailable.adventures.health()).resolves.toMatchObject({ ai: 'DOWN', model: '' });
      await expect(unavailable.adventures.listModels()).resolves.toEqual([]);

      const created = await unavailable.playthroughs.createPlaythrough({ adventureId: 'adv' });
      await unavailable.playthroughs.setParty(created.id, party, key());
      await unavailable.playthroughs.start(created.id, {}, key());
      expect(await unavailable.playthroughs.getPlaythrough(created.id)).toMatchObject({ turnState: 'FAILED', failureReason: 'AI_UNAVAILABLE' });

      const { jobId } = await unavailable.adventures.generateAdventure(config());
      expect(await unavailable.adventures.getGenerationJob(jobId)).toMatchObject({ status: 'FAILED', error: 'AI_UNAVAILABLE' });
    });

    it('ignores a failure for a request that is no longer pending', async () => {
      const { id } = await startedPlaythrough();
      const before = await repos.playthroughs.get(id);
      await failSceneRequest(repos, ctx, id, 'stale-request', 'AI_UNAVAILABLE');
      await failSceneRequest(repos, ctx, 'missing', 'x', 'AI_UNAVAILABLE');
      expect(await repos.playthroughs.get(id)).toEqual(before);
    });
  });
});
