import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  generateAccessToken,
  isAuthorized,
  readAccessToken,
  safeEqual,
  sessionCookie,
  sessionValue,
} from '../accessToken';
import { ensureAccessToken, envVarFrom, upsertEnvVar } from '../envFile';

const TOKEN = 'abcdefghijklmnopqrstuvwxyz0123456789_-AB';

const request = (headers: Record<string, string>) => new Request('http://127.0.0.1:3000/api/x', { headers });

describe('access token', () => {
  it('generates 43-character url-safe tokens and rejects weak ones', () => {
    const token = generateAccessToken();
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(generateAccessToken()).not.toBe(token);
    expect(readAccessToken({ API_ACCESS_TOKEN: ` ${token} ` })).toBe(token);
    expect(readAccessToken({ API_ACCESS_TOKEN: 'short' })).toBeUndefined();
    expect(readAccessToken({ API_ACCESS_TOKEN: `${TOKEN} with spaces` })).toBeUndefined();
    expect(readAccessToken({})).toBeUndefined();
  });

  it('accepts the bearer token or the session cookie, nothing else', () => {
    expect(isAuthorized(request({ authorization: `Bearer ${TOKEN}` }), TOKEN)).toBe(true);
    expect(isAuthorized(request({ cookie: `a=1; am_session=${sessionValue(TOKEN)}` }), TOKEN)).toBe(true);
    expect(isAuthorized(request({ authorization: `Basic ${TOKEN}` }), TOKEN)).toBe(false);
    expect(isAuthorized(request({ authorization: 'Bearer nope' }), TOKEN)).toBe(false);
    expect(isAuthorized(request({ cookie: `am_session=${TOKEN}` }), TOKEN)).toBe(false);
    expect(isAuthorized(request({ cookie: 'other=1' }), TOKEN)).toBe(false);
    expect(isAuthorized(request({}), TOKEN)).toBe(false);
  });

  it('derives session values from the token, so rotating it ends sessions', () => {
    expect(sessionValue(TOKEN)).toBe(sessionValue(TOKEN));
    expect(sessionValue(TOKEN)).not.toBe(sessionValue(`${TOKEN}x`));
    expect(sessionCookie(TOKEN)).not.toContain(TOKEN);
    expect(safeEqual('abc', 'abc')).toBe(true);
    expect(safeEqual('abc', 'abd')).toBe(false);
    expect(safeEqual('abc', 'abcd')).toBe(false);
  });
});

describe('.env.local handling', () => {
  it('appends or replaces a variable and keeps the line endings', () => {
    expect(upsertEnvVar('', 'A', '1', 'note')).toBe('# note\nA=1\n');
    expect(upsertEnvVar('X=1\n\n', 'A', '2')).toBe('X=1\n\nA=2\n');
    expect(upsertEnvVar('X=1\r\nA=old\r\nY=2', 'A', 'new')).toBe('X=1\r\nA=new\r\nY=2');
    expect(upsertEnvVar('export A=old', 'A', 'new')).toBe('A=new');
    expect(upsertEnvVar('AB=1', 'A', '2')).toBe('AB=1\n\nA=2\n');
  });

  it('reads plain and quoted values', () => {
    expect(envVarFrom('X=1\nA = "quoted"\n', 'A')).toBe('quoted');
    expect(envVarFrom('A=plain', 'A')).toBe('plain');
    expect(envVarFrom('AB=1', 'A')).toBeUndefined();
  });

  describe('ensureAccessToken', () => {
    let dir: string;
    beforeEach(async () => {
      dir = await mkdtemp(join(tmpdir(), 'am-token-'));
    });
    afterEach(async () => {
      await rm(dir, { recursive: true, force: true });
    });

    it('creates .env.local with a token when nothing exists', async () => {
      const env: Record<string, string | undefined> = {};
      expect(await ensureAccessToken(join(dir, '.env.local'), env)).toBe('created');
      const content = await readFile(join(dir, '.env.local'), 'utf8');
      expect(envVarFrom(content, 'API_ACCESS_TOKEN')).toBe(env.API_ACCESS_TOKEN);
      expect(readAccessToken(env)).toBeDefined();
    });

    it('keeps the rest of an existing file and replaces a weak token', async () => {
      const path = join(dir, '.env.local');
      await writeFile(path, 'MONGO_DB=adventure_master\nAPI_ACCESS_TOKEN=weak\n');
      const env: Record<string, string | undefined> = { API_ACCESS_TOKEN: 'weak' };
      expect(await ensureAccessToken(path, env)).toBe('created');
      const content = await readFile(path, 'utf8');
      expect(content).toContain('MONGO_DB=adventure_master');
      expect(content.match(/API_ACCESS_TOKEN=/g)).toHaveLength(1);
      expect(envVarFrom(content, 'API_ACCESS_TOKEN')).toBe(env.API_ACCESS_TOKEN);
    });

    it('reuses a valid token from the environment or the file without writing', async () => {
      const path = join(dir, '.env.local');
      expect(await ensureAccessToken(path, { API_ACCESS_TOKEN: TOKEN })).toBe('existing');
      await expect(readFile(path, 'utf8')).rejects.toMatchObject({ code: 'ENOENT' });

      await writeFile(path, `API_ACCESS_TOKEN=${TOKEN}\n`);
      const env: Record<string, string | undefined> = {};
      expect(await ensureAccessToken(path, env)).toBe('existing');
      expect(env.API_ACCESS_TOKEN).toBe(TOKEN);
    });
  });
});
