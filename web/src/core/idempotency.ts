import { fail } from './errors';

// Idempotency-Key handling (technical-description.md §6.7). Storage is up to the caller:
// it keeps `fingerprint` per (scope, key) together with the original response.

/** JSON with sorted object keys, so equal payloads always give the same fingerprint. */
export function stableStringify(value: unknown): string {
  if (value === undefined) return 'null';
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, entry]) => entry !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([key, entry]) => `${JSON.stringify(key)}:${stableStringify(entry)}`);
  return `{${entries.join(',')}}`;
}

export const idempotencyFingerprint = (payload: unknown): string => stableStringify(payload);

export type IdempotencyOutcome = 'NEW' | 'REPLAY';

/**
 * NEW: process the request and store the fingerprint. REPLAY: return the stored response.
 * The same key with a different payload is a client bug and fails with IDEMPOTENCY_CONFLICT.
 */
export function checkIdempotency(storedFingerprint: string | undefined, fingerprint: string): IdempotencyOutcome {
  if (storedFingerprint === undefined) return 'NEW';
  if (storedFingerprint !== fingerprint) fail('IDEMPOTENCY_CONFLICT', 'Idempotency key reused with a different payload', 409);
  return 'REPLAY';
}
