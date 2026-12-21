import type { Db } from 'mongodb';
import { createAdventureRepository, type AdventureRepository } from './adventureRepository';
import { getDb } from './client';
import { createGenerationJobRepository, type GenerationJobRepository } from './generationJobRepository';
import { createIdempotencyRepository, type IdempotencyRepository } from './idempotencyRepository';
import { createPlaythroughRepository, type PlaythroughRepository } from './playthroughRepository';

// Server-only persistence layer. Route handlers (step 4) get their repositories from here.

export interface Repositories {
  adventures: AdventureRepository;
  playthroughs: PlaythroughRepository;
  generationJobs: GenerationJobRepository;
  idempotency: IdempotencyRepository;
}

export function createRepositories(db: Db): Repositories {
  return {
    adventures: createAdventureRepository(db),
    playthroughs: createPlaythroughRepository(db),
    generationJobs: createGenerationJobRepository(db),
    idempotency: createIdempotencyRepository(db),
  };
}

/** Repositories on the shared connection configured by MONGO_URI and MONGO_DB. */
export async function getRepositories(): Promise<Repositories> {
  return createRepositories(await getDb());
}

export { closeMongo, connectMongo } from './client';
export { readMongoConfig, MongoConfigError, type MongoConfig } from './config';
export { UnsafeDocumentError } from './documents';
export { COLLECTIONS, IDEMPOTENCY_TTL_SECONDS } from './indexes';
export { StaleRecordError, type Versioned } from './playthroughRepository';
export { jobView, type GenerationJobRecord, type JobProgress } from './generationJobRepository';
