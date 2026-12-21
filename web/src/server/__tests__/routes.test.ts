import type { Db, MongoClient } from 'mongodb';
import { adventure, config } from '@/core/__tests__/fixtures';
import * as aiModels from '@/app/api/ai/models/route';
import * as adventureById from '@/app/api/adventures/[id]/route';
import * as generate from '@/app/api/adventures/generate/route';
import * as adventures from '@/app/api/adventures/route';
import * as jobById from '@/app/api/generation-jobs/[jobId]/route';
import * as health from '@/app/api/health/route';
import * as abandon from '@/app/api/playthroughs/[id]/abandon/route';
import * as decisions from '@/app/api/playthroughs/[id]/decisions/route';
import * as nodes from '@/app/api/playthroughs/[id]/nodes/route';
import * as party from '@/app/api/playthroughs/[id]/party/route';
import * as regenerate from '@/app/api/playthroughs/[id]/regenerate/route';
import * as retry from '@/app/api/playthroughs/[id]/retry/route';
import * as playthroughById from '@/app/api/playthroughs/[id]/route';
import * as start from '@/app/api/playthroughs/[id]/start/route';
import * as undo from '@/app/api/playthroughs/[id]/undo/route';
import * as current from '@/app/api/playthroughs/current/route';
import * as playthroughs from '@/app/api/playthroughs/route';
import * as session from '@/app/api/session/route';
import { closeMongo, createRepositories } from '../db';
import { clearCollections, describeWithMongo, mongoTestUri, openTestDb } from './mongoTestDb';

// The route handlers end to end: real Request objects, the real service wiring (getServices) and
// MongoDB. The tests run without an AI provider (AI_PROVIDER unset) and without the demo seed, so
// generation requests end in AI_UNAVAILABLE. AI generation itself is covered in aiGeneration.test.ts.

jest.setTimeout(30_000);

type Handler = (request: Request, context: { params: Promise<Record<string, string>> }) => Promise<Response>;

/** Parsed JSON response body; tests index into it freely, mismatches fail the assertions. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- arbitrary JSON in assertions
type Json = any;

interface CallOptions {
  body?: unknown;
  key?: string;
  params?: Record<string, string>;
  headers?: Record<string, string>;
}

const TOKEN = 'route-test-token-0123456789-abcdefghij';

async function call(handler: unknown, method: string, options: CallOptions = {}) {
  const headers: Record<string, string> = {
    host: '127.0.0.1:3000',
    origin: 'http://127.0.0.1:3000',
    authorization: `Bearer ${TOKEN}`,
    ...options.headers,
  };
  if (options.body !== undefined) headers['content-type'] = 'application/json';
  if (options.key) headers['idempotency-key'] = options.key;
  const request = new Request('http://127.0.0.1:3000/api/test', {
    method,
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  const response = await (handler as Handler)(request, { params: Promise.resolve(options.params ?? {}) });
  return { status: response.status, body: (await response.json()) as { success: boolean; data?: Json; code?: string } };
}

describeWithMongo('API routes', () => {
  let client: MongoClient;
  let db: Db;
  const ENV_NAMES = ['MONGO_URI', 'MONGO_DB', 'API_ACCESS_TOKEN', 'AI_PROVIDER', 'SEED_DEMO_ADVENTURES'] as const;
  const saved = Object.fromEntries(ENV_NAMES.map((name) => [name, process.env[name]]));
  let keyCounter = 0;
  const key = () => `route-key-${String(++keyCounter).padStart(4, '0')}`;

  beforeAll(async () => {
    ({ client, db } = await openTestDb('am_routes'));
    process.env.MONGO_URI = mongoTestUri;
    process.env.MONGO_DB = db.databaseName;
    process.env.API_ACCESS_TOKEN = TOKEN;
    process.env.SEED_DEMO_ADVENTURES = 'false';
    delete process.env.AI_PROVIDER;
  });

  beforeEach(async () => {
    await clearCollections(db);
    await createRepositories(db).adventures.insert(adventure());
  });

  afterAll(async () => {
    await closeMongo();
    await db?.dropDatabase();
    await client?.close();
    for (const name of ENV_NAMES) {
      if (saved[name] === undefined) delete process.env[name];
      else process.env[name] = saved[name];
    }
  });

  it('requires the access token everywhere except /health and /session', async () => {
    const anonymous = { headers: { authorization: '' } };
    expect(await call(adventures.GET, 'GET', anonymous)).toMatchObject({ status: 401, body: { code: 'UNAUTHORIZED' } });
    expect((await call(playthroughs.POST, 'POST', { ...anonymous, body: { adventureId: 'adv' } })).status).toBe(401);
    expect((await call(health.GET, 'GET', anonymous)).status).toBe(200);
  });

  it('logs a browser in with the token and accepts its session cookie', async () => {
    const wrong = await call(session.POST, 'POST', { headers: { authorization: '' }, body: { token: 'wrong-token' } });
    expect(wrong).toMatchObject({ status: 401, body: { code: 'UNAUTHORIZED' } });

    const login = new Request('http://127.0.0.1:3000/api/session', {
      method: 'POST',
      headers: { host: '127.0.0.1:3000', origin: 'http://127.0.0.1:3000', 'content-type': 'application/json' },
      body: JSON.stringify({ token: TOKEN }),
    });
    const response = await session.POST(login);
    expect(response.status).toBe(200);
    const cookie = response.headers.get('set-cookie') ?? '';
    expect(cookie).toMatch(/^am_session=[\w-]+; Path=\/api; HttpOnly; SameSite=Strict; Max-Age=\d+$/);
    expect(cookie).not.toContain(TOKEN);

    const withCookie = { headers: { authorization: '', cookie: `theme=dark; ${cookie.split(';')[0]}` } };
    expect((await call(adventures.GET, 'GET', withCookie)).status).toBe(200);

    const logout = await session.DELETE(new Request('http://127.0.0.1:3000/api/session', { method: 'DELETE', headers: { host: '127.0.0.1:3000' } }));
    expect(logout.headers.get('set-cookie')).toContain('Max-Age=0');
  });

  it('GET /health and /ai/models report that no AI provider is configured', async () => {
    expect(await call(health.GET, 'GET')).toEqual({ status: 200, body: { success: true, data: { backend: 'UP', ai: 'DOWN', model: '', mock: false } } });
    expect(await call(aiModels.GET, 'GET')).toEqual({ status: 200, body: { success: true, data: [] } });
  });

  it('serves adventures: list, read, patch and not found', async () => {
    const list = await call(adventures.GET, 'GET');
    expect(list.body.data).toEqual([expect.objectContaining({ id: 'adv', title: 'Testäventyret' })]);

    expect((await call(adventureById.GET, 'GET', { params: { id: 'adv' } })).body.data.keyScenes).toHaveLength(3);
    const patched = await call(adventureById.PATCH, 'PATCH', { params: { id: 'adv' }, body: { title: 'Ändrad' } });
    expect(patched).toMatchObject({ status: 200, body: { data: { title: 'Ändrad' } } });

    expect(await call(adventureById.GET, 'GET', { params: { id: 'nope' } })).toMatchObject({
      status: 404,
      body: { success: false, code: 'ADVENTURE_NOT_FOUND' },
    });
    expect(await call(adventureById.PATCH, 'PATCH', { params: { id: 'adv' }, body: { $set: { title: 'x' } } })).toMatchObject({
      status: 400,
      body: { code: 'VALIDATION_FAILED' },
    });
  });

  it('runs a skeleton job to AI_UNAVAILABLE and can cancel', async () => {
    const started = await call(generate.POST, 'POST', { body: config({ keySceneCount: 40 }) });
    expect(started.status).toBe(202);
    const job = await call(jobById.GET, 'GET', { params: { jobId: started.body.data.jobId } });
    expect(job.body.data).toEqual({ id: started.body.data.jobId, status: 'FAILED', step: 1, totalSteps: 7, error: 'AI_UNAVAILABLE' });
    expect(await call(jobById.DELETE, 'DELETE', { params: { jobId: started.body.data.jobId } })).toEqual({
      status: 200,
      body: { success: true, data: null },
    });
    expect((await call(generate.POST, 'POST', { body: config({ keySceneCount: 2 }) })).status).toBe(400);
    expect((await call(jobById.GET, 'GET', { params: { jobId: 'missing' } })).status).toBe(404);
  });

  it('drives a playthrough through the playthrough routes', async () => {
    expect((await call(current.GET, 'GET')).status).toBe(404);

    const created = await call(playthroughs.POST, 'POST', { body: { adventureId: 'adv' } });
    expect(created).toMatchObject({ status: 201, body: { data: { status: 'SETUP', adventureTitle: 'Testäventyret' } } });
    const id = created.body.data.id as string;
    const params = { id };
    expect((await call(playthroughs.POST, 'POST', { body: { adventureId: 'adv' } })).body.code).toBe('PLAYTHROUGH_ACTIVE');

    const members = [{ seat: 1, playerName: 'Lisa', characterOptionId: 'knight', characterName: 'Sir Ebba' }];
    expect((await call(party.PUT, 'PUT', { params, body: { members } })).body.code).toBe('VALIDATION_FAILED'); // no key
    const withParty = await call(party.PUT, 'PUT', { params, body: { members }, key: key() });
    expect(withParty).toMatchObject({ status: 200, body: { data: { party: [{ archetype: 'Riddaren' }] } } });

    expect((await call(start.POST, 'POST', { params, body: {}, key: key() })).status).toBe(202);
    const failed = await call(playthroughById.GET, 'GET', { params });
    expect(failed.body.data).toMatchObject({ status: 'ACTIVE', turnState: 'FAILED', failureReason: 'AI_UNAVAILABLE' });
    expect((await call(current.GET, 'GET')).body.data.id).toBe(id);

    expect((await call(retry.POST, 'POST', { params, body: {}, key: key() })).status).toBe(202);
    expect(await call(regenerate.POST, 'POST', { params, body: {}, key: key() })).toMatchObject({
      status: 409,
      body: { code: 'INVALID_TURN_STATE' },
    });
    expect(await call(undo.POST, 'POST', { params, body: {}, key: key() })).toMatchObject({ status: 409 });
    expect(await call(decisions.POST, 'POST', { params, body: { nodeId: 'n1', choiceId: 'talk' }, key: key() })).toMatchObject({
      status: 409,
      body: { code: 'INVALID_TURN_STATE' },
    });
    expect(await call(nodes.GET, 'GET', { params })).toEqual({ status: 200, body: { success: true, data: [] } });

    const abandonKey = key();
    expect(await call(abandon.POST, 'POST', { params, body: {}, key: abandonKey })).toMatchObject({
      status: 200,
      body: { data: { status: 'ABANDONED' } },
    });
    // Same key, same payload: replayed, not an error.
    expect((await call(abandon.POST, 'POST', { params, body: {}, key: abandonKey })).status).toBe(200);
    expect((await call(current.GET, 'GET')).status).toBe(404);
    expect((await call(playthroughById.GET, 'GET', { params: { id: 'missing' } })).body.code).toBe('PLAYTHROUGH_NOT_FOUND');
  });

  it('rejects foreign origins and malformed bodies', async () => {
    expect(await call(playthroughs.POST, 'POST', { body: { adventureId: 'adv' }, headers: { origin: 'https://evil.example' } })).toMatchObject({
      status: 403,
      body: { code: 'FORBIDDEN_ORIGIN' },
    });
    expect((await call(adventures.GET, 'GET', { headers: { host: 'evil.example' } })).status).toBe(403);

    const raw = new Request('http://127.0.0.1:3000/api/playthroughs', {
      method: 'POST',
      headers: { host: '127.0.0.1:3000', 'content-type': 'application/json', authorization: `Bearer ${TOKEN}` },
      body: '{not json',
    });
    const response = await playthroughs.POST(raw);
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: 'VALIDATION_FAILED' });
  });
});
