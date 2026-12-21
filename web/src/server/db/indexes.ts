import type { Db } from 'mongodb';

// Collection names and indexes. Everything an index enforces is listed here, so the data rules
// (technical-description.md §5.3) can be read in one place.

export const COLLECTIONS = {
  adventures: 'adventures',
  playthroughs: 'playthroughs',
  generationJobs: 'generationJobs',
  idempotencyKeys: 'idempotencyKeys',
} as const;

/** How long an Idempotency-Key is remembered. Clients only retry within seconds; a day is generous. */
export const IDEMPOTENCY_TTL_SECONDS = 24 * 60 * 60;

/** Creates all indexes. Idempotent: existing indexes with the same definition are left as they are. */
export async function ensureIndexes(db: Db): Promise<void> {
  await Promise.all([
    db.collection(COLLECTIONS.adventures).createIndex({ createdAt: -1 }, { name: 'createdAt_desc' }),

    // At most one playthrough in SETUP or ACTIVE: `inProgress` is set to true only for those,
    // so a unique partial index on it rejects a second one atomically, without a transaction.
    db
      .collection(COLLECTIONS.playthroughs)
      .createIndex(
        { inProgress: 1 },
        { name: 'one_in_progress', unique: true, partialFilterExpression: { inProgress: true } },
      ),
    db.collection(COLLECTIONS.playthroughs).createIndex({ adventureId: 1, createdAt: -1 }, { name: 'adventure_createdAt' }),
    db.collection(COLLECTIONS.playthroughs).createIndex({ turnState: 1 }, { name: 'turnState' }),

    db.collection(COLLECTIONS.generationJobs).createIndex({ status: 1 }, { name: 'status' }),

    db
      .collection(COLLECTIONS.idempotencyKeys)
      .createIndex({ createdAt: 1 }, { name: 'ttl', expireAfterSeconds: IDEMPOTENCY_TTL_SECONDS }),
  ]);
}
