import { fail } from '@/core/errors';

// Request guards and parsing shared by all /api routes.

/** Largest accepted JSON body. A full 40-key-scene skeleton in a PATCH stays well below this. */
export const MAX_BODY_BYTES = 512 * 1024;

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9_-]{8,128}$/;

const hostname = (host: string) => host.replace(/:\d+$/, '').toLowerCase();

/**
 * Local-only protection (technical-description.md §10). The app listens on 127.0.0.1, but a web page
 * in the same browser can still send requests to it:
 * - `Host` must be a loopback name, which defeats DNS rebinding (an attacker's domain resolving to 127.0.0.1).
 * - A mutating request that carries `Origin` must come from this app's own origin, which defeats CSRF.
 *   Requests without `Origin` (curl, server-side tools) are not sent by a cross-site page and are allowed.
 */
export function assertLocalRequest(request: Request): void {
  const host = request.headers.get('host');
  if (!host || !LOOPBACK_HOSTS.has(hostname(host))) fail('FORBIDDEN_ORIGIN', 'Host is not a loopback address', 403);
  if (SAFE_METHODS.has(request.method)) return;

  const origin = request.headers.get('origin');
  if (origin === null) return;
  let originHost: string;
  try {
    originHost = new URL(origin).host;
  } catch {
    fail('FORBIDDEN_ORIGIN', 'Malformed Origin header', 403);
  }
  if (originHost.toLowerCase() !== host.toLowerCase()) fail('FORBIDDEN_ORIGIN', 'Cross-origin request rejected', 403);
}

/** Parses a JSON body. An empty body is `undefined`; the caller's schema decides whether that is allowed. */
export async function readJson(request: Request): Promise<unknown> {
  const contentType = request.headers.get('content-type');
  const declaredLength = Number(request.headers.get('content-length') ?? 0);
  if (declaredLength > MAX_BODY_BYTES) fail('VALIDATION_FAILED', 'Request body too large', 413);

  const text = await request.text();
  if (Buffer.byteLength(text) > MAX_BODY_BYTES) fail('VALIDATION_FAILED', 'Request body too large', 413);
  if (text.trim() === '') return undefined;
  if (!contentType?.toLowerCase().startsWith('application/json')) {
    fail('VALIDATION_FAILED', 'Content-Type must be application/json', 415);
  }
  try {
    return JSON.parse(text);
  } catch {
    fail('VALIDATION_FAILED', 'Request body is not valid JSON', 400);
  }
}

/** The required `Idempotency-Key` header of mutating playthrough routes (technical-description.md §6.8). */
export function idempotencyKeyOf(request: Request): string {
  const key = request.headers.get('idempotency-key')?.trim();
  if (!key) fail('VALIDATION_FAILED', 'Idempotency-Key header is required', 400);
  if (!IDEMPOTENCY_KEY_PATTERN.test(key)) fail('VALIDATION_FAILED', 'Idempotency-Key must be 8-128 characters of A-Z, a-z, 0-9, _ or -', 400);
  return key;
}

/** True for ids that can exist (UUIDs and the seeded slug ids). Anything else is answered with "not found". */
export const isWellFormedId = (id: string): boolean => ID_PATTERN.test(id);
