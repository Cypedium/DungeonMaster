import os from 'node:os';
import { MongoClient, type Db, type MongoClientOptions } from 'mongodb';
import { readMongoConfig, type MongoConfig } from './config';
import { ensureIndexes } from './indexes';

// One MongoClient per server process. In development, Next.js reloads modules on every change,
// so the connection is cached on globalThis to avoid opening a new pool per reload.

export const CLIENT_OPTIONS: MongoClientOptions = {
  /** Optional record fields are left out of documents instead of being stored as null. */
  ignoreUndefined: true,
  /**
   * Hands the driver the `os` module instead of letting it `import('os')` dynamically.
   * Dynamic import fails inside Jest's CommonJS sandbox, which makes the handshake miss its driver metadata.
   */
  runtimeAdapters: { os },
  appName: 'adventure-master',
  serverSelectionTimeoutMS: 5000,
};

interface MongoCache {
  connection?: Promise<{ client: MongoClient; db: Db }>;
}

const globalCache = globalThis as typeof globalThis & { __adventureMasterMongo?: MongoCache };
const cache: MongoCache = (globalCache.__adventureMasterMongo ??= {});

/** Connects, creates indexes and returns the database. */
export async function connectMongo(config: MongoConfig): Promise<{ client: MongoClient; db: Db }> {
  const client = new MongoClient(config.uri, CLIENT_OPTIONS);
  try {
    await client.connect();
    const db = client.db(config.dbName);
    await ensureIndexes(db);
    return { client, db };
  } catch (error) {
    await client.close().catch(() => undefined);
    throw error;
  }
}

/** The shared database handle, configured from MONGO_URI and MONGO_DB. A failed connection is retried on the next call. */
export function getDb(): Promise<Db> {
  if (!cache.connection) {
    const connection = connectMongo(readMongoConfig());
    cache.connection = connection;
    connection.catch(() => {
      if (cache.connection === connection) cache.connection = undefined;
    });
  }
  return cache.connection.then(({ db }) => db);
}

/** Closes the shared connection (tests, graceful shutdown). */
export async function closeMongo(): Promise<void> {
  const connection = cache.connection;
  cache.connection = undefined;
  if (connection) await (await connection).client.close();
}
