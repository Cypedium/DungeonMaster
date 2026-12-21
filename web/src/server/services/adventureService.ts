import { fail } from '@/core/errors';
import { skeletonStepCount } from '@/core/limits';
import type { DomainContext } from '@/core/playthrough';
import { adventurePatchSchema, parseAdventureConfig, parseOrFail } from '@/core/schemas';
import type { Adventure, AdventureSummary, GenerationJob, Health } from '@/core/types';
import { adventureSummary } from '@/core/views';
import { jobView, type GenerationJobRecord, type Repositories } from '../db';
import { isWellFormedId } from '../http/request';
import { handOver, type Generation } from './generation';

// Health, models, skeleton generation jobs and adventures. Same behaviour as the mock API
// (src/client/mocks/mockApi.ts), backed by MongoDB.

export interface AdventureService {
  health(): Promise<Health>;
  listModels(): Promise<string[]>;
  generateAdventure(body: unknown): Promise<{ jobId: string }>;
  getGenerationJob(jobId: string): Promise<GenerationJob>;
  cancelGenerationJob(jobId: string): Promise<void>;
  listAdventures(): Promise<AdventureSummary[]>;
  getAdventure(id: string): Promise<Adventure>;
  updateAdventure(id: string, body: unknown): Promise<Adventure>;
}

export function createAdventureService(repos: Repositories, generation: Generation, ctx: DomainContext): AdventureService {
  // The contract has no dedicated code for an unknown job; the mock API answers VALIDATION_FAILED with 404 too.
  const unknownJob = (): never => fail('VALIDATION_FAILED', 'Unknown generation job', 404);
  const adventureNotFound = (id: string): never => fail('ADVENTURE_NOT_FOUND', `Adventure ${id} not found`, 404);

  const findJob = async (jobId: string) =>
    (isWellFormedId(jobId) ? await repos.generationJobs.findById(jobId) : null) ?? unknownJob();

  const getAdventure = (id: string) => (isWellFormedId(id) ? repos.adventures.get(id) : adventureNotFound(id));

  return {
    async health() {
      const { ai, model } = await generation.status();
      return { backend: 'UP', ai, model, mock: false };
    },

    listModels: () => generation.listModels(),

    async generateAdventure(body) {
      const config = parseAdventureConfig(body);
      const now = ctx.now();
      const job: GenerationJobRecord = {
        id: ctx.newId(),
        config,
        status: 'RUNNING',
        step: 1,
        totalSteps: skeletonStepCount(config.keySceneCount),
        createdAt: now,
        updatedAt: now,
      };
      await repos.generationJobs.insert(job);
      await handOver(() => generation.enqueueSkeleton(job.id));
      return { jobId: job.id };
    },

    async getGenerationJob(jobId) {
      return jobView(await findJob(jobId));
    },

    async cancelGenerationJob(jobId) {
      await findJob(jobId);
      // Only a RUNNING job can be cancelled; cancelling a finished job is a no-op, as in the mock.
      await repos.generationJobs.updateRunning(jobId, { status: 'CANCELLED' }, ctx.now());
    },

    async listAdventures() {
      return (await repos.adventures.list()).map(adventureSummary);
    },

    getAdventure,

    async updateAdventure(id, body) {
      const patch = parseOrFail(adventurePatchSchema, body, 'adventure patch');
      const adventure = await getAdventure(id);
      const updated: Adventure = { ...adventure, ...structuredClone(patch), updatedAt: ctx.now() };
      await repos.adventures.replace(updated);
      return updated;
    },
  };
}
