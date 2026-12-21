import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

// Local access token for the API. The app has no user accounts (one game master, one machine), so the
// token proves that a caller can read the app's own .env.local: other local programs and web pages
// cannot. It is generated on first start (src/instrumentation.ts) and never printed or sent to the page.
//
// Browsers present it once on the login screen and then carry a session cookie; scripts send
// `Authorization: Bearer <token>`.

export const ACCESS_TOKEN_ENV = 'API_ACCESS_TOKEN';
export const SESSION_COOKIE = 'am_session';
export const SESSION_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

/** 32 random bytes as base64url give 43 characters; shorter values are treated as missing. */
const MIN_TOKEN_LENGTH = 32;
const TOKEN_PATTERN = /^[A-Za-z0-9_-]+$/;
const SESSION_CONTEXT = 'adventure-master-session-v1';

export const generateAccessToken = (): string => randomBytes(32).toString('base64url');

export const isValidAccessToken = (value: string | undefined): value is string =>
  value !== undefined && value.length >= MIN_TOKEN_LENGTH && TOKEN_PATTERN.test(value);

/** The configured token, or undefined when it is missing or too weak (the API then refuses every call). */
export function readAccessToken(env: Record<string, string | undefined> = process.env): string | undefined {
  const value = env[ACCESS_TOKEN_ENV]?.trim();
  return isValidAccessToken(value) ? value : undefined;
}

/**
 * The cookie value for a browser session: an HMAC of the token, so the cookie never contains the token
 * itself, and rotating the token in .env.local ends every session.
 */
export const sessionValue = (token: string): string => createHmac('sha256', token).update(SESSION_CONTEXT).digest('base64url');

/** Constant-time comparison, so response timing reveals nothing about the expected value. */
export function safeEqual(actual: string, expected: string): boolean {
  const a = Buffer.from(actual);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

function cookieValue(request: Request, name: string): string | undefined {
  const header = request.headers.get('cookie');
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const separator = part.indexOf('=');
    if (separator > 0 && part.slice(0, separator).trim() === name) return part.slice(separator + 1).trim();
  }
  return undefined;
}

/** True if the request carries the token as a bearer token or a valid session cookie. */
export function isAuthorized(request: Request, token: string): boolean {
  const authorization = request.headers.get('authorization');
  if (authorization?.startsWith('Bearer ') && safeEqual(authorization.slice('Bearer '.length).trim(), token)) return true;
  const session = cookieValue(request, SESSION_COOKIE);
  return session !== undefined && safeEqual(session, sessionValue(token));
}

/** Set-Cookie for a new session. HttpOnly (no script access), SameSite=Strict (never sent cross-site), API paths only. */
export const sessionCookie = (token: string): string =>
  `${SESSION_COOKIE}=${sessionValue(token)}; Path=/api; HttpOnly; SameSite=Strict; Max-Age=${SESSION_MAX_AGE_SECONDS}`;

export const clearedSessionCookie = (): string => `${SESSION_COOKIE}=; Path=/api; HttpOnly; SameSite=Strict; Max-Age=0`;
