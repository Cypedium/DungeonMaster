import type { Db } from 'mongodb';
import { fail } from '@/core/errors';
import { isInProgress, type PlaythroughRecord } from '@/core/playthrough';
import { fromDoc, isDuplicateKeyError, toDoc, type Doc } from './documents';
import { COLLECTIONS } from './indexes';

// A playthrough is one document: party, nodes and decisions are embedded, matching the
// PlaythroughRecord aggregate the domain core works on. A playthrough stays small
// (at most 40 key scenes with a few intermediate scenes each), far below MongoDB's 16 MB limit.

/** A record together with the version it was read at, for optimistic locking. */
export interface Versioned<T> {
  record: T;
  version: number;
}

/** The document changed since it was read. The caller re-reads and re-applies the transition. */
export class StaleRecordError extends Error {
  constructor(id: string) {
    super(`Playthrough ${id} was modified concurrently`);
    this.name = 'StaleRecordError';
  }
}

type PlaythroughDoc = Doc<PlaythroughRecord> & {
  /** true while SETUP or ACTIVE, absent otherwise; backs the unique index `one_in_progress`. */
  inProgress?: true;
  version: number;
};

const STORAGE_FIELDS = ['inProgress', 'version'] as const;

export interface PlaythroughRepository {
  findById(id: string): Promise<Versioned<PlaythroughRecord> | null>;
  /** Like findById, but fails with PLAYTHROUGH_NOT_FOUND. */
  get(id: string): Promise<Versioned<PlaythroughRecord>>;
  /** The playthrough in SETUP or ACTIVE, if any (`GET /playthroughs/current`). */
  findInProgress(): Promise<Versioned<PlaythroughRecord> | null>;
  listByAdventure(adventureId: string): Promise<PlaythroughRecord[]>;
  /** Playthroughs waiting for the AI; on startup these have lost their job (technical-description.md §6.8). */
  listGenerating(): Promise<Versioned<PlaythroughRecord>[]>;
  /** Inserts a new playthrough. Fails with PLAYTHROUGH_ACTIVE if another one is in progress. */
  insert(record: PlaythroughRecord): Promise<Versioned<PlaythroughRecord>>;
  /**
   * Stores the result of a transition if the document is still at `expectedVersion`.
   * Throws StaleRecordError otherwise, and PLAYTHROUGH_NOT_FOUND if it no longer exists.
   */
  update(record: PlaythroughRecord, expectedVersion: number): Promise<Versioned<PlaythroughRecord>>;
}

function toPlaythroughDoc(record: PlaythroughRecord, version: number): PlaythroughDoc {
  return { ...toDoc(record), ...(isInProgress(record) ? { inProgress: true as const } : {}), version };
}

function fromPlaythroughDoc(doc: PlaythroughDoc): Versioned<PlaythroughRecord> {
  return { record: fromDoc<PlaythroughRecord>(doc, STORAGE_FIELDS), version: doc.version };
}

export function createPlaythroughRepository(db: Db): PlaythroughRepository {
  const collection = db.collection<PlaythroughDoc>(COLLECTIONS.playthroughs);
  const alreadyActive = (): never => fail('PLAYTHROUGH_ACTIVE', 'Another playthrough is in progress', 409);

  const findById = async (id: string) => {
    const doc = await collection.findOne({ _id: id });
    return doc ? fromPlaythroughDoc(doc) : null;
  };

  return {
    findById,

    async get(id) {
      return (await findById(id)) ?? fail('PLAYTHROUGH_NOT_FOUND', `Playthrough ${id} not found`, 404);
    },

    async findInProgress() {
      const doc = await collection.findOne({ inProgress: true });
      return doc ? fromPlaythroughDoc(doc) : null;
    },

    async listByAdventure(adventureId) {
      const docs = await collection.find({ adventureId }).sort({ createdAt: -1, _id: 1 }).toArray();
      return docs.map((doc) => fromPlaythroughDoc(doc).record);
    },

    async listGenerating() {
      const docs = await collection.find({ turnState: 'GENERATING' }).toArray();
      return docs.map(fromPlaythroughDoc);
    },

    async insert(record) {
      const doc = toPlaythroughDoc(record, 1);
      try {
        await collection.insertOne(doc);
      } catch (error) {
        if (isDuplicateKeyError(error) && isInProgress(record)) alreadyActive();
        throw error;
      }
      return { record: structuredClone(record), version: 1 };
    },

    async update(record, expectedVersion) {
      const version = expectedVersion + 1;
      let matched: number;
      try {
        // replaceOne removes `inProgress` when the playthrough ends, which frees the unique index.
        const result = await collection.replaceOne({ _id: record.id, version: expectedVersion }, toPlaythroughDoc(record, version));
        matched = result.matchedCount;
      } catch (error) {
        if (isDuplicateKeyError(error)) alreadyActive();
        throw error;
      }
      if (matched === 0) {
        const exists = await collection.countDocuments({ _id: record.id }, { limit: 1 });
        if (exists === 0) fail('PLAYTHROUGH_NOT_FOUND', `Playthrough ${record.id} not found`, 404);
        throw new StaleRecordError(record.id);
      }
      return { record: structuredClone(record), version };
    },
  };
}
