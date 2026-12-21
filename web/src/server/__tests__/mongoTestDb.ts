import { randomUUID } from 'node:crypto';
import { MongoClient, type Db } from 'mongodb';
import { CLIENT_OPTIONS } from '../db/client';
import { COLLECTIONS, ensureIndexes } from '../db/indexes';

// Shared setup for tests that need MongoDB. They run only when MONGO_TEST_URI is set
// (see .env.example); each suite gets its own database, dropped afterwards.

export const mongoTestUri = process.env.MONGO_TEST_URI;
export const describeWithMongo = mongoTestUri ? describe : describe.skip;

export const uniqueDbName = (prefix: string) => `${prefix}_${randomUUID().slice(0, 8)}`;

export async function openTestDb(prefix: string): Promise<{ client: MongoClient; db: Db }> {
  const client = new MongoClient(mongoTestUri as string, CLIENT_OPTIONS);
  await client.connect();
  const db = client.db(uniqueDbName(prefix));
  await ensureIndexes(db);
  return { client, db };
}

export async function clearCollections(db: Db): Promise<void> {
  await Promise.all(Object.values(COLLECTIONS).map((name) => db.collection(name).deleteMany({})));
}
