import type { Db } from 'mongodb';
import { fail } from '@/core/errors';
import type { Adventure } from '@/core/types';
import { fromDoc, toDoc, type Doc } from './documents';
import { COLLECTIONS } from './indexes';

// Adventures are stored as one document each: the skeleton is always read and edited as a whole.

export interface AdventureRepository {
  /** All adventures, newest first. */
  list(): Promise<Adventure[]>;
  findById(id: string): Promise<Adventure | null>;
  /** Like findById, but fails with ADVENTURE_NOT_FOUND. */
  get(id: string): Promise<Adventure>;
  insert(adventure: Adventure): Promise<void>;
  /** Replaces an existing adventure (after a validated PATCH). Fails with ADVENTURE_NOT_FOUND. */
  replace(adventure: Adventure): Promise<void>;
  /** Removes an adventure; used to drop a skeleton whose job was cancelled while it was being stored. */
  delete(id: string): Promise<void>;
}

export function createAdventureRepository(db: Db): AdventureRepository {
  const collection = db.collection<Doc<Adventure>>(COLLECTIONS.adventures);
  const notFound = (id: string): never => fail('ADVENTURE_NOT_FOUND', `Adventure ${id} not found`, 404);

  const findById = async (id: string) => {
    const doc = await collection.findOne({ _id: id });
    return doc ? fromDoc<Adventure>(doc) : null;
  };

  return {
    async list() {
      const docs = await collection.find().sort({ createdAt: -1, _id: 1 }).toArray();
      return docs.map((doc) => fromDoc<Adventure>(doc));
    },
    findById,
    async get(id) {
      return (await findById(id)) ?? notFound(id);
    },
    async insert(adventure) {
      await collection.insertOne(toDoc(adventure));
    },
    async replace(adventure) {
      const result = await collection.replaceOne({ _id: adventure.id }, toDoc(adventure));
      if (result.matchedCount === 0) notFound(adventure.id);
    },
    async delete(id) {
      await collection.deleteOne({ _id: id });
    },
  };
}
