import type { ErrorCode } from '@/core/types';

// The response envelope of every /api route (technical-description.md §8.1).
// `message` is for developers and logs; the UI maps `code` to Swedish text.

/** API responses carry live game state and must never be cached by the browser or a proxy. */
const NO_STORE = { 'Cache-Control': 'no-store' };

export function ok<T>(data: T, status = 200): Response {
  return Response.json({ success: true, data }, { status, headers: NO_STORE });
}

export function errorResponse(code: ErrorCode, message: string, status: number): Response {
  return Response.json({ success: false, code, message }, { status, headers: NO_STORE });
}
