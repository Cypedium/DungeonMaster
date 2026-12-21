import type { Db } from 'mongodb';
import { checkIdempotency, idempotencyFingerprint, type IdempotencyOutcome } from '@/core/idempotency';
import { isDuplicateKeyError } from './documents';
import { COLLECTIONS } from './indexes';

// Idempotency-Key storage (technical-description.md §6.8). Keys expire through a TTL index.
// As in the mock API, a replay returns the current state of the resource rather than a stored
// response, so only the payload fingerprint is kept.

interface IdempotencyDoc {
  /** `${scope}:${key}`, e.g. `playthrough:<id>:decisions:<key>`. */
  _id: string;
  fingerprint: string;
  createdAt: Date;
}

export interface IdempotencyRepository {
  /**
   * Claims `key` for this payload. NEW: process the request. REPLAY: the same request was seen before.
   * Fails with IDEMPOTENCY_CONFLICT if the key was used with a different payload.
   * The claim is atomic, so two concurrent identical requests cannot both get NEW.
   */
  claim(scope: string, key: string, payload: unknown, now: number): Promise<IdempotencyOutcome>;
  /** Releases a claim when processing failed, so the client may retry with the same key. */
  release(scope: string, key: string): Promise<void>;
}

const scopedId = (scope: string, key: string) => `${scope}:${key}`;

export function createIdempotencyRepository(db: Db): IdempotencyRepository {
  const collection = db.collection<IdempotencyDoc>(COLLECTIONS.idempotencyKeys);

  const claim = async (scope: string, key: string, payload: unknown, now: number): Promise<IdempotencyOutcome> => {
    const id = scopedId(scope, key);
    const fingerprint = idempotencyFingerprint(payload ?? null);
    try {
      await collection.insertOne({ _id: id, fingerprint, createdAt: new Date(now) });
      return 'NEW';
    } catch (error) {
      if (!isDuplicateKeyError(error)) throw error;
    }
    const existing = await collection.findOne({ _id: id });
    // Expired or released between the insert and the read: claim it again.
    if (!existing) return claim(scope, key, payload, now);
    return checkIdempotency(existing.fingerprint, fingerprint);
  };

  return {
    claim,

    async release(scope, key) {
      await collection.deleteOne({ _id: scopedId(scope, key) });
    },
  };
}
