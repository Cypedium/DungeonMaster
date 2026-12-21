import { randomUUID } from 'node:crypto';
import { MongoClient, type Db } from 'mongodb';
import { DomainError } from '@/core/errors';
import {
  abandon,
  completeGeneration,
  createPlaythrough,
  setParty,
  startPlaythrough,
  submitDecision,
  type PlaythroughRecord,
} from '@/core/playthrough';
import { adventure, config, testContext } from '@/core/__tests__/fixtures';
import { CLIENT_OPTIONS } from '../client';
import { COLLECTIONS, ensureIndexes, IDEMPOTENCY_TTL_SECONDS } from '../indexes';
import { createRepositories, StaleRecordError, type Repositories } from '../index';
import type { GenerationJobRecord } from '../generationJobRepository';

// Integration tests against a real MongoDB (docker compose up -d). They run only when
// MONGO_TEST_URI is set, e.g. in .env.test.local; each run uses its own database and drops it.

jest.setTimeout(20_000);

const uri = process.env.MONGO_TEST_URI;
const describeWithMongo = uri ? describe : describe.skip;

if (!uri) {
  console.info('MongoDB repository tests skipped: set MONGO_TEST_URI (see .env.example).');
}

const expectDomainError = async (promise: Promise<unknown>, code: string) => {
  await expect(promise).rejects.toBeInstanceOf(DomainError);
  await expect(promise).rejects.toMatchObject({ code });
};

describeWithMongo('MongoDB repositories', () => {
  let client: MongoClient;
  let db: Db;
  let repos: Repositories;

  beforeAll(async () => {
    client = new MongoClient(uri as string, CLIENT_OPTIONS);
    await client.connect();
    db = client.db(`am_test_${randomUUID().slice(0, 8)}`);
    await ensureIndexes(db);
    repos = createRepositories(db);
  });

  afterEach(async () => {
    await Promise.all(Object.values(COLLECTIONS).map((name) => db.collection(name).deleteMany({})));
  });

  afterAll(async () => {
    await db?.dropDatabase();
    await client?.close();
  });

  describe('shared connection', () => {
    it('connects from MONGO_URI / MONGO_DB, reuses the connection and closes it', async () => {
      const dbName = `${db.databaseName}_shared`;
      const saved = { uri: process.env.MONGO_URI, db: process.env.MONGO_DB };
      process.env.MONGO_URI = uri;
      process.env.MONGO_DB = dbName;
      try {
        const { getRepositories, closeMongo } = await import('../index');
        const { getDb } = await import('../client');
        const repos = await getRepositories();
        await repos.adventures.insert(adventure({ id: 'shared' }));
        const shared = await getDb();
        expect(shared).toBe(await getDb());
        expect(shared.databaseName).toBe(dbName);
        expect((await shared.collection(COLLECTIONS.playthroughs).indexes()).map((index) => index.name)).toContain('one_in_progress');
        await shared.dropDatabase();
        await closeMongo();
        await closeMongo(); // no-op when already closed
      } finally {
        for (const [name, value] of [['MONGO_URI', saved.uri], ['MONGO_DB', saved.db]] as const) {
          if (value === undefined) delete process.env[name];
          else process.env[name] = value;
        }
      }
    });
  });

  describe('indexes', () => {
    it('are created idempotently', async () => {
      await ensureIndexes(db);
      const playthroughIndexes = await db.collection(COLLECTIONS.playthroughs).indexes();
      expect(playthroughIndexes.find((index) => index.name === 'one_in_progress')).toMatchObject({ unique: true });
      const ttl = (await db.collection(COLLECTIONS.idempotencyKeys).indexes()).find((index) => index.name === 'ttl');
      expect(ttl?.expireAfterSeconds).toBe(IDEMPOTENCY_TTL_SECONDS);
    });
  });

  describe('adventures', () => {
    it('inserts, lists newest first, reads and replaces', async () => {
      await repos.adventures.insert(adventure({ id: 'old', createdAt: 1 }));
      await repos.adventures.insert(adventure({ id: 'new', createdAt: 2, config: config({ keySceneCount: 40 }) }));

      expect((await repos.adventures.list()).map((entry) => entry.id)).toEqual(['new', 'old']);
      const stored = await repos.adventures.get('new');
      expect(stored).toEqual(adventure({ id: 'new', createdAt: 2, config: config({ keySceneCount: 40 }) }));

      await repos.adventures.replace({ ...stored, title: 'Ändrad', updatedAt: 5 });
      expect(await repos.adventures.get('new')).toMatchObject({ title: 'Ändrad', updatedAt: 5 });
    });

    it('fails with ADVENTURE_NOT_FOUND', async () => {
      expect(await repos.adventures.findById('missing')).toBeNull();
      await expectDomainError(repos.adventures.get('missing'), 'ADVENTURE_NOT_FOUND');
      await expectDomainError(repos.adventures.replace(adventure({ id: 'missing' })), 'ADVENTURE_NOT_FOUND');
    });
  });

  describe('playthroughs', () => {
    const party = [{ seat: 1, playerName: 'Ada', characterOptionId: 'knight', characterName: 'Sir Ada' }];

    /** A playthrough in ACTIVE/GENERATING with optional fields (pending, parentDecisionId) left out. */
    async function activePlaythrough(ctx = testContext()) {
      const created = createPlaythrough(ctx, 'adv', []);
      const inserted = await repos.playthroughs.insert(created);
      const started = startPlaythrough(ctx, setParty(ctx, created, adventure(), party));
      return { ctx, stored: await repos.playthroughs.update(started, inserted.version) };
    }

    it('round-trips the aggregate without storing undefined fields as null', async () => {
      const { ctx, stored } = await activePlaythrough();
      const pending = stored.record.pending?.id as string;
      const withNode = completeGeneration(ctx, stored.record, pending, {
        type: 'SCENE',
        keySceneId: 'ks1',
        text: 'Ni står vid sjön.',
        choices: [
          { id: 'talk', label: 'Prata' },
          { id: 'paddle', label: 'Paddla', check: { who: 'Alla', ability: 'Smidighet', difficulty: 'NORMAL' } },
        ],
        storyChanges: [
          { op: 'ADD_FLAG', key: 'at_lake' },
          { op: 'SET_NPC_ATTITUDE', npcId: 'giant', attitude: 'WARY' },
        ],
        aiMeta: { templateId: 'intro', routes: { talk: 'n2' } },
      });
      const saved = await repos.playthroughs.update(withNode, stored.version);

      const read = await repos.playthroughs.get(withNode.id);
      expect(read).toEqual(saved);
      expect(read.record).toEqual(withNode);
      expect(read.version).toBe(3);

      const raw = await db.collection(COLLECTIONS.playthroughs).findOne({ _id: withNode.id as never });
      expect(raw).not.toHaveProperty('pending');
      expect(raw?.nodes[0]).not.toHaveProperty('parentDecisionId');
      expect(raw).toMatchObject({ inProgress: true, version: 3 });
    });

    it('allows only one playthrough in SETUP or ACTIVE', async () => {
      const { ctx, stored } = await activePlaythrough();
      expect((await repos.playthroughs.findInProgress())?.record.id).toBe(stored.record.id);

      const second = createPlaythrough(ctx, 'adv', []); // the core check is bypassed on purpose
      await expectDomainError(repos.playthroughs.insert(second), 'PLAYTHROUGH_ACTIVE');

      // Ending the first one frees the slot.
      await repos.playthroughs.update(abandon(ctx, stored.record), stored.version);
      expect(await repos.playthroughs.findInProgress()).toBeNull();
      await expect(repos.playthroughs.insert(second)).resolves.toMatchObject({ version: 1 });
    });

    it('stores finished playthroughs side by side', async () => {
      const ctx = testContext();
      for (let index = 0; index < 3; index += 1) {
        const pt = createPlaythrough(ctx, 'adv', []);
        const inserted = await repos.playthroughs.insert(pt);
        await repos.playthroughs.update(abandon(ctx, pt), inserted.version);
        ctx.tick(10);
      }
      const list = await repos.playthroughs.listByAdventure('adv');
      expect(list).toHaveLength(3);
      expect(list.map((pt) => pt.createdAt)).toEqual([1020, 1010, 1000]);
      expect(list.every((pt: PlaythroughRecord) => pt.status === 'ABANDONED')).toBe(true);
    });

    it('rejects a write based on a stale version (optimistic locking)', async () => {
      const { ctx, stored } = await activePlaythrough();
      const pending = stored.record.pending?.id as string;
      const node = { type: 'SCENE' as const, text: 'x', choices: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }], storyChanges: [] };
      const first = completeGeneration(ctx, stored.record, pending, node);
      await repos.playthroughs.update(first, stored.version);

      const concurrent = abandon(ctx, stored.record);
      await expect(repos.playthroughs.update(concurrent, stored.version)).rejects.toBeInstanceOf(StaleRecordError);

      // Re-reading and re-applying succeeds.
      const fresh = await repos.playthroughs.get(first.id);
      const decided = submitDecision(ctx, fresh.record, { nodeId: fresh.record.nodes[0].id, choiceId: 'a' });
      await expect(repos.playthroughs.update(decided, fresh.version)).resolves.toMatchObject({ version: fresh.version + 1 });
    });

    it('lists playthroughs waiting for the AI and reports missing ones', async () => {
      const { stored } = await activePlaythrough();
      expect((await repos.playthroughs.listGenerating()).map((entry) => entry.record.id)).toEqual([stored.record.id]);
      expect(await repos.playthroughs.findById('missing')).toBeNull();
      await expectDomainError(repos.playthroughs.get('missing'), 'PLAYTHROUGH_NOT_FOUND');
      await expectDomainError(repos.playthroughs.update({ ...stored.record, id: 'missing' }, 1), 'PLAYTHROUGH_NOT_FOUND');
    });
  });

  describe('generation jobs', () => {
    const job = (id: string): GenerationJobRecord => ({
      id,
      config: config({ keySceneCount: 20 }),
      status: 'RUNNING',
      step: 1,
      totalSteps: 5,
      createdAt: 1,
      updatedAt: 1,
    });

    it('updates progress only while running', async () => {
      await repos.generationJobs.insert(job('j1'));
      expect(await repos.generationJobs.updateRunning('j1', { step: 3, error: undefined }, 2)).toMatchObject({ step: 3, updatedAt: 2 });
      expect(await repos.generationJobs.updateRunning('j1', { status: 'CANCELLED' }, 3)).toMatchObject({ status: 'CANCELLED' });

      // A late result must not revive a cancelled job.
      expect(await repos.generationJobs.updateRunning('j1', { status: 'COMPLETE', adventureId: 'adv' }, 4)).toBeNull();
      expect(await repos.generationJobs.findById('j1')).toEqual({ ...job('j1'), step: 3, status: 'CANCELLED', updatedAt: 3 });
      expect(await repos.generationJobs.findById('missing')).toBeNull();
    });

    it('fails all running jobs on startup', async () => {
      await repos.generationJobs.insert(job('j1'));
      await repos.generationJobs.insert(job('j2'));
      await repos.generationJobs.insert({ ...job('j3'), status: 'COMPLETE', adventureId: 'adv' });

      expect(await repos.generationJobs.failAllRunning('AI_UNAVAILABLE', 9)).toBe(2);
      expect(await repos.generationJobs.findById('j1')).toMatchObject({ status: 'FAILED', error: 'AI_UNAVAILABLE', updatedAt: 9 });
      expect(await repos.generationJobs.findById('j3')).toMatchObject({ status: 'COMPLETE' });
    });
  });

  describe('idempotency keys', () => {
    const scope = 'playthrough:p1:decisions';

    it('claims a key once and replays the same payload', async () => {
      expect(await repos.idempotency.claim(scope, 'k1', { choiceId: 'a' }, 1)).toBe('NEW');
      expect(await repos.idempotency.claim(scope, 'k1', { choiceId: 'a' }, 2)).toBe('REPLAY');
      // Keys are scoped: the same key elsewhere is a new request.
      expect(await repos.idempotency.claim('playthrough:p2:decisions', 'k1', { choiceId: 'a' }, 3)).toBe('NEW');
    });

    it('rejects the same key with another payload', async () => {
      await repos.idempotency.claim(scope, 'k1', { choiceId: 'a' }, 1);
      await expectDomainError(repos.idempotency.claim(scope, 'k1', { choiceId: 'b' }, 2), 'IDEMPOTENCY_CONFLICT');
    });

    it('lets only one of two concurrent identical requests through', async () => {
      const outcomes = await Promise.all([1, 2, 3].map(() => repos.idempotency.claim(scope, 'k2', null, 1)));
      expect(outcomes.filter((outcome) => outcome === 'NEW')).toHaveLength(1);
    });

    it('can be released after a failed request', async () => {
      await repos.idempotency.claim(scope, 'k3', { customText: 'x' }, 1);
      await repos.idempotency.release(scope, 'k3');
      expect(await repos.idempotency.claim(scope, 'k3', { customText: 'y' }, 2)).toBe('NEW');
    });
  });
});
