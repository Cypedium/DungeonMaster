import type { Db, MongoClient } from 'mongodb';
import type { DecisionRequest, PlaythroughView } from '@/core/types';
import { config, testContext } from '@/core/__tests__/fixtures';
import { OATH_ADVENTURE_ID } from '@/shared/scripted/oathAdventure';
import { AiError, type AiAdapter } from '../../ai/adapter';
import { createFakeAdapter } from '../../ai/fakeAdapter';
import { createSerialQueue, type SerialQueue } from '../../ai/serialQueue';
import { createRepositories, type Repositories } from '../../db';
import { clearCollections, describeWithMongo, openTestDb } from '../../__tests__/mongoTestDb';
import { createAiGeneration } from '../aiGeneration';
import { createServices, type Services } from '../index';
import { demoAdventures, recoverInterruptedWork, seedDemoAdventures } from '../startup';

// AI generation end to end: services -> queue -> adapter -> core -> MongoDB, with the fake adapter.

jest.setTimeout(120_000);

const PREFERRED = ['inn', 'ash', 'leave', 'ask', 'follow', 'break', 'back', 'trust', 'truth', 'invite', 'paint', 'shell', 'help', 'bell', 'place', 'careful', 'oath', 'persuade', 'in', 'talk', 'answer', 'together', 'box', 'passage', 'nacre', 'plan', 'wait', 'evidence', 'crack', 'tower', 'machine', 'scale', 'share', 'teach'];

const golden = (view: PlaythroughView): Omit<DecisionRequest, 'nodeId'> => {
  if (view.turnState === 'AWAITING_CHECK') return { checkResult: 'SUCCESS' };
  if (view.currentNode!.type === 'COMBAT') return { combatResult: 'WON' };
  const ids = view.currentNode!.choices.map((choice) => choice.id);
  return { choiceId: PREFERRED.find((id) => ids.includes(id)) ?? ids[0] };
};

describeWithMongo('AI generation', () => {
  let client: MongoClient;
  let db: Db;
  let repos: Repositories;
  let queue: SerialQueue;
  let services: Services;
  let ctx: ReturnType<typeof testContext>;
  let keyCounter = 0;
  const key = () => `ai-key-${String(++keyCounter).padStart(6, '0')}`;

  const withAdapter = (adapter: AiAdapter) => {
    queue = createSerialQueue('test');
    services = createServices(repos, createAiGeneration(repos, ctx, adapter, queue), ctx);
  };

  beforeAll(async () => {
    ({ client, db } = await openTestDb('am_ai'));
    repos = createRepositories(db);
  });

  beforeEach(async () => {
    await clearCollections(db);
    ctx = testContext();
    withAdapter(createFakeAdapter(0));
    await seedDemoAdventures(repos);
  });

  afterAll(async () => {
    await db?.dropDatabase();
    await client?.close();
  });

  async function settled(id: string) {
    await queue.idle();
    return services.playthroughs.getPlaythrough(id);
  }

  async function start(adventureId: string, characterOptionId: string) {
    const created = await services.playthroughs.createPlaythrough({ adventureId });
    await services.playthroughs.setParty(created.id, { members: [{ seat: 1, playerName: 'Lisa', characterOptionId, characterName: 'Mira' }] }, key());
    const started = await services.playthroughs.start(created.id, {}, key());
    expect(started.turnState).toBe('GENERATING'); // the response does not wait for the AI
    return settled(created.id);
  }

  it('seeds the demo adventures once', async () => {
    expect(await seedDemoAdventures(repos)).toBe(0);
    const list = await services.adventures.listAdventures();
    expect(list.map((entry) => entry.id).sort()).toEqual(demoAdventures().map((adventure) => adventure.id).sort());
    expect(list.find((entry) => entry.id === OATH_ADVENTURE_ID)).toMatchObject({ title: 'Drakens sista ed', keySceneCount: 20 });
  });

  it('plays "Drakens sista ed" through all 20 key scenes to victory', async () => {
    let view = await start(OATH_ADVENTURE_ID, 'smith');
    const visited = new Set<number>();
    for (let step = 0; step < 300 && view.currentNode?.type !== 'ENDING'; step += 1) {
      expect(view.turnState).not.toBe('FAILED');
      visited.add(view.keyScene?.index ?? -1);
      await services.playthroughs.submitDecision(view.id, { nodeId: view.currentNode!.id, ...golden(view) } as DecisionRequest, key());
      view = await settled(view.id);
    }
    expect(view).toMatchObject({ status: 'FINISHED', keyScene: { index: 20, total: 20 } });
    expect(visited.size).toBe(20);
    expect((await services.playthroughs.getStory(view.id))[0].node.text).toContain('Mira');
  });

  it('ignores a result for a request that was abandoned while the AI was working', async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const fake = createFakeAdapter(0);
    withAdapter({
      ...fake,
      async generateScene(input) {
        await gate;
        return fake.generateScene(input);
      },
    });

    const created = await services.playthroughs.createPlaythrough({ adventureId: OATH_ADVENTURE_ID });
    await services.playthroughs.setParty(created.id, { members: [{ seat: 1, playerName: 'Lisa', characterOptionId: 'smith', characterName: 'Mira' }] }, key());
    await services.playthroughs.start(created.id, {}, key());
    await services.playthroughs.abandon(created.id, {}, key());
    release();
    const view = await settled(created.id);
    expect(view.status).toBe('ABANDONED');
    expect(view.currentNode).toBeUndefined();
  });

  it('turns adapter errors into a FAILED turn with the AI error code, and retries', async () => {
    const fake = createFakeAdapter(0);
    let failNext: AiError | Error | undefined = new AiError('AI_TIMEOUT', 'slow');
    const flaky: AiAdapter = {
      ...fake,
      async generateScene(input) {
        const error = failNext;
        failNext = undefined;
        if (error) throw error;
        return fake.generateScene(input);
      },
    };
    withAdapter(flaky);
    const log = jest.spyOn(console, 'error').mockImplementation(() => undefined);

    const failed = await start(OATH_ADVENTURE_ID, 'smith');
    expect(failed).toMatchObject({ turnState: 'FAILED', failureReason: 'AI_TIMEOUT' });

    await services.playthroughs.retry(failed.id, {}, key());
    expect(await settled(failed.id)).toMatchObject({ turnState: 'AWAITING_DECISION' });

    failNext = new Error('unexpected');
    const view = await services.playthroughs.getPlaythrough(failed.id);
    await services.playthroughs.regenerate(view.id, {}, key());
    expect(await settled(view.id)).toMatchObject({ turnState: 'FAILED', failureReason: 'AI_UNAVAILABLE' });
    expect(log).toHaveBeenCalledWith(expect.stringContaining('[ai:fake] scene'));
    log.mockRestore();
  });

  it('generates a skeleton into a new adventure and reports progress', async () => {
    const { jobId } = await services.adventures.generateAdventure(config({ keySceneCount: 12, title: 'Mitt äventyr', playerCount: 4 }));
    expect(await services.adventures.getGenerationJob(jobId)).toMatchObject({ status: 'RUNNING', totalSteps: 4 });
    await queue.idle();

    const job = await services.adventures.getGenerationJob(jobId);
    expect(job).toMatchObject({ status: 'COMPLETE', step: 4, totalSteps: 4, adventureId: expect.any(String) });
    expect(await services.adventures.getAdventure(job.adventureId!)).toMatchObject({ title: 'Mitt äventyr', schemaVersion: 1 });
  });

  it('cancels a running skeleton job between steps and stores nothing', async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const fake = createFakeAdapter(0);
    withAdapter({
      ...fake,
      async generateSkeleton(skeletonConfig, reportStep) {
        await gate; // hold the job until the test has cancelled it
        return fake.generateSkeleton(skeletonConfig, reportStep);
      },
    });

    const before = (await services.adventures.listAdventures()).length;
    const { jobId } = await services.adventures.generateAdventure(config());
    await services.adventures.cancelGenerationJob(jobId);
    release();
    await queue.idle();

    expect(await services.adventures.getGenerationJob(jobId)).toMatchObject({ status: 'CANCELLED' });
    expect(await services.adventures.listAdventures()).toHaveLength(before);
  });

  it('fails a skeleton job with the adapter error code', async () => {
    const log = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    withAdapter({
      ...createFakeAdapter(0),
      generateSkeleton: async () => {
        throw new AiError('AI_INVALID_RESPONSE', 'bad skeleton');
      },
    });
    const { jobId } = await services.adventures.generateAdventure(config());
    await queue.idle();
    expect(await services.adventures.getGenerationJob(jobId)).toMatchObject({ status: 'FAILED', error: 'AI_INVALID_RESPONSE' });
    log.mockRestore();
  });

  it('marks AI work lost by a restart as failed', async () => {
    withAdapter({ ...createFakeAdapter(0), generateScene: () => new Promise(() => undefined) }); // never answers
    const created = await services.playthroughs.createPlaythrough({ adventureId: OATH_ADVENTURE_ID });
    await services.playthroughs.setParty(created.id, { members: [{ seat: 1, playerName: 'Lisa', characterOptionId: 'smith', characterName: 'Mira' }] }, key());
    await services.playthroughs.start(created.id, {}, key());
    await repos.generationJobs.insert({ id: 'lost-job', config: config(), status: 'RUNNING', step: 2, totalSteps: 3, createdAt: 1, updatedAt: 1 });

    expect(await recoverInterruptedWork(repos, ctx)).toEqual({ playthroughs: 1, jobs: 1 });
    expect(await services.playthroughs.getPlaythrough(created.id)).toMatchObject({ turnState: 'FAILED', failureReason: 'AI_UNAVAILABLE' });
    expect(await services.adventures.getGenerationJob('lost-job')).toMatchObject({ status: 'FAILED', error: 'AI_UNAVAILABLE' });
    expect(await recoverInterruptedWork(repos, ctx)).toEqual({ playthroughs: 0, jobs: 0 });
  });

  it('reports the adapter status and models', async () => {
    await expect(services.adventures.health()).resolves.toEqual({ backend: 'UP', ai: 'UP', model: 'fake-scripted', mock: false });
    await expect(services.adventures.listModels()).resolves.toEqual(['fake-scripted']);
  });
});
