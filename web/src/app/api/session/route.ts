import { z } from 'zod';
import { fail } from '@/core/errors';
import { parseOrFail } from '@/core/schemas';
import { clearedSessionCookie, readAccessToken, safeEqual, sessionCookie } from '@/server/auth/accessToken';
import { ok } from '@/server/http/envelope';
import { readJson } from '@/server/http/request';
import { route } from '@/server/http/route';

const loginSchema = z.strictObject({ token: z.string().min(1).max(256) });

// POST /api/session: log in with the access token from .env.local; sets an HttpOnly session cookie.
export const POST = route(
  async (request) => {
    const { token } = parseOrFail(loginSchema, await readJson(request), 'login');
    const expected = readAccessToken();
    if (!expected) fail('UNAUTHORIZED', 'API_ACCESS_TOKEN is not configured; restart the server to generate it', 401);
    if (!safeEqual(token.trim(), expected)) fail('UNAUTHORIZED', 'Invalid access token', 401);
    const response = ok(null);
    response.headers.append('Set-Cookie', sessionCookie(expected));
    return response;
  },
  { public: true },
);

// DELETE /api/session: log out (clears the session cookie).
export const DELETE = route(
  async () => {
    const response = ok(null);
    response.headers.append('Set-Cookie', clearedSessionCookie());
    return response;
  },
  { public: true },
);
