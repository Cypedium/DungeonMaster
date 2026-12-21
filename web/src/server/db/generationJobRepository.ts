import type { Db } from 'mongodb';
import type { AdventureConfig, ErrorCode, GenerationJob, JobStatus } from '@/core/types';
import { fromDoc, toDoc, type Doc } from './documents';
import { COLLECTIONS } from './indexes';

// Skeleton generation jobs (`POST /adventures/generate`, `GET /generation-jobs/{id}`).

export interface GenerationJobRecord {
  id: string;
  /** The validated config the skeleton is generated from. */
  config: AdventureConfig;
  status: JobStatus;
  /** 1-based index of the step currently running. */
  step: number;
  totalSteps: number;
  adventureId?: string;
  error?: ErrorCode;
  createdAt: number;
  updatedAt: number;
}

/** Fields a job runner may change on a running job. */
export type JobProgress = Partial<Pick<GenerationJobRecord, 'status' | 'step' | 'totalSteps' | 'adventureId' | 'error'>>;

export interface GenerationJobRepository {
  insert(job: GenerationJobRecord): Promise<void>;
  findById(id: string): Promise<GenerationJobRecord | null>;
  /**
   * Applies `progress` only while the job is RUNNING, so a cancelled or failed job is never
   * revived by a late result. Returns the updated job, or null if it was not running.
   */
  updateRunning(id: string, progress: JobProgress, now: number): Promise<GenerationJobRecord | null>;
  /** Marks every RUNNING job as FAILED; used on startup, when no job can still be running. Returns the count. */
  failAllRunning(error: ErrorCode, now: number): Promise<number>;
}

/** The API view of a job (`GET /generation-jobs/{id}`). */
export function jobView(job: GenerationJobRecord): GenerationJob {
  return {
    id: job.id,
    status: job.status,
    step: job.step,
    totalSteps: job.totalSteps,
    ...(job.adventureId ? { adventureId: job.adventureId } : {}),
    ...(job.error ? { error: job.error } : {}),
  };
}

export function createGenerationJobRepository(db: Db): GenerationJobRepository {
  const collection = db.collection<Doc<GenerationJobRecord>>(COLLECTIONS.generationJobs);

  return {
    async insert(job) {
      await collection.insertOne(toDoc(job));
    },

    async findById(id) {
      const doc = await collection.findOne({ _id: id });
      return doc ? fromDoc<GenerationJobRecord>(doc) : null;
    },

    async updateRunning(id, progress, now) {
      const set = Object.fromEntries(Object.entries({ ...progress, updatedAt: now }).filter(([, value]) => value !== undefined));
      const doc = await collection.findOneAndUpdate(
        { _id: id, status: 'RUNNING' },
        { $set: set },
        { returnDocument: 'after' },
      );
      return doc ? fromDoc<GenerationJobRecord>(doc) : null;
    },

    async failAllRunning(error, now) {
      const result = await collection.updateMany({ status: 'RUNNING' }, { $set: { status: 'FAILED', error, updatedAt: now } });
      return result.modifiedCount;
    },
  };
}
