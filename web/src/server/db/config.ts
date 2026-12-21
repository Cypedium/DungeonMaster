// MongoDB connection settings, read from the environment (.env.local in development).
// The URI may contain credentials: it is never logged or included in error messages.

export interface MongoConfig {
  uri: string;
  dbName: string;
}

const DB_NAME_PATTERN = /^[A-Za-z0-9_-]{1,63}$/;

export class MongoConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MongoConfigError';
  }
}

/** Reads `MONGO_URI` and `MONGO_DB`. Throws a MongoConfigError naming the missing variable, never its value. */
export function readMongoConfig(env: Record<string, string | undefined> = process.env): MongoConfig {
  const uri = env.MONGO_URI?.trim();
  const dbName = env.MONGO_DB?.trim();
  if (!uri) throw new MongoConfigError('MONGO_URI is not set');
  if (!/^mongodb(\+srv)?:\/\//.test(uri)) throw new MongoConfigError('MONGO_URI must start with mongodb:// or mongodb+srv://');
  if (!dbName) throw new MongoConfigError('MONGO_DB is not set');
  if (!DB_NAME_PATTERN.test(dbName)) throw new MongoConfigError('MONGO_DB may only contain letters, digits, _ and -');
  return { uri, dbName };
}
