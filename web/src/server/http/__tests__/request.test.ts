import { DomainError, fail } from '@/core/errors';
import { errorResponse, ok } from '../envelope';
import { assertLocalRequest, idempotencyKeyOf, isWellFormedId, MAX_BODY_BYTES, readJson } from '../request';
import { route } from '../route';

// HTTP guards, parsing and error mapping; no database needed.

const TOKEN = 'test-token-0123456789-abcdefghijklmnop';

const request = (method: string, headers: Record<string, string> = {}, body?: string) =>
  new Request('http://127.0.0.1:3000/api/test', {
    method,
    headers: { host: '127.0.0.1:3000', authorization: `Bearer ${TOKEN}`, ...headers },
    body,
  });

const savedToken = process.env.API_ACCESS_TOKEN;
beforeAll(() => {
  process.env.API_ACCESS_TOKEN = TOKEN;
});
afterAll(() => {
  if (savedToken === undefined) delete process.env.API_ACCESS_TOKEN;
  else process.env.API_ACCESS_TOKEN = savedToken;
});

const codeOf = (fn: () => unknown): string | undefined => {
  try {
    fn();
    return undefined;
  } catch (error) {
    return error instanceof DomainError ? error.code : 'NOT_A_DOMAIN_ERROR';
  }
};

describe('assertLocalRequest', () => {
  it.each(['127.0.0.1:3000', 'localhost:3000', 'LOCALHOST', '[::1]:3000'])('accepts Host %s', (host) => {
    expect(codeOf(() => assertLocalRequest(request('GET', { host })))).toBeUndefined();
  });

  it.each(['evil.example', 'evil.example:3000', '192.168.1.5:3000', '127.0.0.1.evil.example'])('rejects Host %s (DNS rebinding)', (host) => {
    expect(codeOf(() => assertLocalRequest(request('GET', { host })))).toBe('FORBIDDEN_ORIGIN');
  });

  it('accepts same-origin and Origin-less mutations', () => {
    expect(codeOf(() => assertLocalRequest(request('POST', { origin: 'http://127.0.0.1:3000' })))).toBeUndefined();
    expect(codeOf(() => assertLocalRequest(request('POST')))).toBeUndefined();
  });

  it('rejects cross-origin and malformed Origin on mutations, but not on reads', () => {
    expect(codeOf(() => assertLocalRequest(request('POST', { origin: 'https://evil.example' })))).toBe('FORBIDDEN_ORIGIN');
    expect(codeOf(() => assertLocalRequest(request('PUT', { origin: 'http://localhost:3000' })))).toBe('FORBIDDEN_ORIGIN');
    expect(codeOf(() => assertLocalRequest(request('PATCH', { origin: 'null' })))).toBe('FORBIDDEN_ORIGIN');
    expect(codeOf(() => assertLocalRequest(request('GET', { origin: 'https://evil.example' })))).toBeUndefined();
  });
});

describe('readJson', () => {
  const json = { 'content-type': 'application/json; charset=utf-8' };

  it('parses JSON and treats an empty body as undefined', async () => {
    await expect(readJson(request('POST', json, '{"a":1}'))).resolves.toEqual({ a: 1 });
    await expect(readJson(request('POST', {}, ''))).resolves.toBeUndefined();
    await expect(readJson(request('GET'))).resolves.toBeUndefined();
  });

  it('rejects invalid JSON, a wrong content type and oversized bodies', async () => {
    await expect(readJson(request('POST', json, '{oops'))).rejects.toMatchObject({ code: 'VALIDATION_FAILED', status: 400 });
    await expect(readJson(request('POST', { 'content-type': 'text/plain' }, '{}'))).rejects.toMatchObject({ status: 415 });
    const big = JSON.stringify({ text: 'x'.repeat(MAX_BODY_BYTES) });
    await expect(readJson(request('POST', json, big))).rejects.toMatchObject({ status: 413 });
    await expect(readJson(request('POST', { ...json, 'content-length': String(MAX_BODY_BYTES + 1) }, '{}'))).rejects.toMatchObject({
      status: 413,
    });
  });
});

describe('idempotencyKeyOf and ids', () => {
  it('requires a well-formed Idempotency-Key', () => {
    expect(idempotencyKeyOf(request('POST', { 'idempotency-key': ' 3f0c9a1e-77aa-4c5e-9d2b-1b2c3d4e5f60 ' }))).toBe(
      '3f0c9a1e-77aa-4c5e-9d2b-1b2c3d4e5f60',
    );
    expect(codeOf(() => idempotencyKeyOf(request('POST')))).toBe('VALIDATION_FAILED');
    expect(codeOf(() => idempotencyKeyOf(request('POST', { 'idempotency-key': 'short' })))).toBe('VALIDATION_FAILED');
    expect(codeOf(() => idempotencyKeyOf(request('POST', { 'idempotency-key': 'has spaces in it' })))).toBe('VALIDATION_FAILED');
  });

  it('accepts UUIDs and slug ids only', () => {
    expect(isWellFormedId('3f0c9a1e-77aa-4c5e-9d2b-1b2c3d4e5f60')).toBe(true);
    expect(isWellFormedId('demo-oath')).toBe(true);
    expect(isWellFormedId('{"$ne":null}')).toBe(false);
    expect(isWellFormedId('')).toBe(false);
  });
});

describe('route and envelope', () => {
  const body = (response: Response) => response.json() as Promise<Record<string, unknown>>;

  it('wraps data in the success envelope and disables caching', async () => {
    const response = ok({ a: 1 }, 201);
    expect(response.status).toBe(201);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await body(response)).toEqual({ success: true, data: { a: 1 } });
    expect(await body(errorResponse('NOTHING_TO_UNDO', 'm', 409))).toEqual({ success: false, code: 'NOTHING_TO_UNDO', message: 'm' });
  });

  it('passes params, maps domain errors and hides unexpected ones', async () => {
    const echo = route<{ id: string }>(async (_request, { id }) => ok(id));
    expect(await body(await echo(request('GET'), { params: Promise.resolve({ id: 'x1' }) }))).toEqual({ success: true, data: 'x1' });

    const domain = route(async () => fail('PLAYTHROUGH_ACTIVE', 'busy', 409));
    const domainResponse = await domain(request('GET'));
    expect(domainResponse.status).toBe(409);
    expect(await body(domainResponse)).toMatchObject({ code: 'PLAYTHROUGH_ACTIVE' });

    const log = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const crash = route(async () => {
      throw new Error('mongodb://user:secret@host is down');
    });
    const crashResponse = await crash(request('GET'));
    expect(crashResponse.status).toBe(500);
    expect(await body(crashResponse)).toEqual({ success: false, code: 'UNKNOWN', message: 'Internal server error' });
    expect(log).toHaveBeenCalledTimes(1);
    log.mockRestore();

    const forbidden = await echo(request('GET', { host: 'evil.example' }), { params: Promise.resolve({ id: 'x' }) });
    expect(forbidden.status).toBe(403);
  });

  it('requires the access token unless the route is public', async () => {
    const params = { params: Promise.resolve({ id: 'x' }) };
    const echo = route<{ id: string }>(async (_request, { id }) => ok(id));
    const open = route(async () => ok('open'), { public: true });

    const missing = await echo(request('GET', { authorization: '' }), params);
    expect(missing.status).toBe(401);
    expect(await body(missing)).toMatchObject({ code: 'UNAUTHORIZED', message: 'Missing or invalid access token' });
    expect((await echo(request('GET', { authorization: `Bearer ${TOKEN}x` }), params)).status).toBe(401);
    expect((await open(request('GET', { authorization: '' }))).status).toBe(200);

    delete process.env.API_ACCESS_TOKEN;
    const unconfigured = await echo(request('GET'), params);
    expect(await body(unconfigured)).toMatchObject({ code: 'UNAUTHORIZED', message: expect.stringContaining('not configured') });
    process.env.API_ACCESS_TOKEN = TOKEN;
  });
});
