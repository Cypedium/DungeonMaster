import { chmod, readFile, writeFile } from 'node:fs/promises';
import { ACCESS_TOKEN_ENV, generateAccessToken, isValidAccessToken, readAccessToken } from './accessToken';

// Creates the access token on server start and stores it in .env.local (git-ignored).

/** Sets `name=value` in dotenv text: replaces an existing assignment, or appends one with a comment. */
export function upsertEnvVar(content: string, name: string, value: string, comment?: string): string {
  const eol = content.includes('\r\n') ? '\r\n' : '\n';
  const lines = content === '' ? [] : content.split(/\r?\n/);
  const index = lines.findIndex((line) => new RegExp(`^\\s*(export\\s+)?${name}\\s*=`).test(line));
  if (index >= 0) {
    lines[index] = `${name}=${value}`;
    return lines.join(eol);
  }
  while (lines.length > 0 && lines[lines.length - 1].trim() === '') lines.pop();
  const block = [...(comment ? [`# ${comment}`] : []), `${name}=${value}`];
  return [...lines, ...(lines.length > 0 ? [''] : []), ...block, ''].join(eol);
}

/** Reads an unquoted `name=value` from dotenv text. */
export function envVarFrom(content: string, name: string): string | undefined {
  const match = content.match(new RegExp(`^\\s*(?:export\\s+)?${name}\\s*=\\s*(.*)$`, 'm'));
  return match?.[1].trim().replace(/^(['"])(.*)\1$/, '$2');
}

export type TokenOutcome = 'existing' | 'created';

/**
 * Makes sure an access token exists: keeps a valid one from the environment or the file, otherwise
 * generates one, writes it to `envPath` and puts it into `env`. The token value is never logged.
 */
export async function ensureAccessToken(envPath: string, env: Record<string, string | undefined> = process.env): Promise<TokenOutcome> {
  if (readAccessToken(env)) return 'existing';

  let content = '';
  try {
    content = await readFile(envPath, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  const fromFile = envVarFrom(content, ACCESS_TOKEN_ENV);
  if (isValidAccessToken(fromFile)) {
    env[ACCESS_TOKEN_ENV] = fromFile;
    return 'existing';
  }

  const token = generateAccessToken();
  const comment = 'Local API access token, generated on first start. Paste it on the login screen; keep it private.';
  await writeFile(envPath, upsertEnvVar(content, ACCESS_TOKEN_ENV, token, comment), { encoding: 'utf8', mode: 0o600 });
  await chmod(envPath, 0o600).catch(() => undefined); // best effort; Windows ignores POSIX modes
  env[ACCESS_TOKEN_ENV] = token;
  return 'created';
}
