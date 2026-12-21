import { decidePacing } from '@/core/pacing';
import { completeGeneration, liveNodes, type DomainContext, type NewStoryNode } from '@/core/playthrough';
import type { Adventure, ErrorCode } from '@/core/types';
import { AiError, GenerationCancelled, type AiAdapter } from '../ai/adapter';
import type { SerialQueue } from '../ai/serialQueue';
import { StaleRecordError, type Repositories } from '../db';
import { failSceneRequest, type Generation } from './generation';

// Generation backed by an AI adapter. Work is queued and runs one call at a time after the HTTP
// response (technical-description.md §6.8); results are stored through the pure core transitions,
// so a result for a request that is no longer pending (undo, abandon, retry) is ignored.

const MAX_WRITE_ATTEMPTS = 3;

const describe = (error: unknown) =>
  error instanceof Error ? `${error.name}: ${error.message}` : String(error);

/** AI errors keep their code; anything unexpected is reported to the table as "AI unavailable". */
const failureCode = (error: unknown): ErrorCode => (error instanceof AiError ? error.code : 'AI_UNAVAILABLE');

export function createAiGeneration(repos: Repositories, ctx: DomainContext, adapter: AiAdapter, queue: SerialQueue): Generation {
  async function storeScene(playthroughId: string, requestId: string, node: NewStoryNode): Promise<void> {
    for (let attempt = 1; attempt <= MAX_WRITE_ATTEMPTS; attempt += 1) {
      const current = await repos.playthroughs.findById(playthroughId);
      if (!current) return;
      const next = completeGeneration(ctx, current.record, requestId, node);
      if (next === current.record) return; // no longer pending
      try {
        await repos.playthroughs.update(next, current.version);
        return;
      } catch (error) {
        if (!(error instanceof StaleRecordError) || attempt === MAX_WRITE_ATTEMPTS) throw error;
      }
    }
  }

  async function runScene(playthroughId: string, requestId: string): Promise<void> {
    const current = await repos.playthroughs.findById(playthroughId);
    const pt = current?.record;
    if (!pt || pt.turnState !== 'GENERATING' || pt.pending?.id !== requestId) return; // superseded while queued

    let node: NewStoryNode;
    try {
      const adventure = await repos.adventures.get(pt.adventureId);
      const pacing = decidePacing(adventure.keyScenes, adventure.config.length, liveNodes(pt));
      node = await adapter.generateScene({ adventure, playthrough: pt, request: pt.pending, pacing });
    } catch (error) {
      console.error(`[ai:${adapter.name}] scene for playthrough ${playthroughId} failed: ${describe(error)}`);
      await failSceneRequest(repos, ctx, playthroughId, requestId, failureCode(error));
      return;
    }
    await storeScene(playthroughId, requestId, node);
  }

  async function runSkeleton(jobId: string): Promise<void> {
    const job = await repos.generationJobs.findById(jobId);
    if (!job || job.status !== 'RUNNING') return;

    const stillRunning = async (progress: Parameters<Repositories['generationJobs']['updateRunning']>[1]) =>
      (await repos.generationJobs.updateRunning(jobId, progress, ctx.now())) !== null;

    try {
      const draft = await adapter.generateSkeleton(job.config, (step) => stillRunning({ step }));
      const now = ctx.now();
      const adventure: Adventure = { ...draft, id: ctx.newId(), schemaVersion: 1, createdAt: now, updatedAt: now };
      await repos.adventures.insert(adventure);
      if (!(await stillRunning({ status: 'COMPLETE', step: job.totalSteps, adventureId: adventure.id }))) {
        await repos.adventures.delete(adventure.id); // cancelled while the skeleton was being stored
      }
    } catch (error) {
      if (error instanceof GenerationCancelled) return;
      console.error(`[ai:${adapter.name}] skeleton job ${jobId} failed: ${describe(error)}`);
      await stillRunning({ status: 'FAILED', error: failureCode(error) });
    }
  }

  return {
    status: () => adapter.status(),
    listModels: () => adapter.listModels(),
    async enqueueScene(playthroughId, requestId) {
      queue.add(() => runScene(playthroughId, requestId));
    },
    async enqueueSkeleton(jobId) {
      queue.add(() => runSkeleton(jobId));
    },
  };
}
