import { failGeneration, type DomainContext } from '@/core/playthrough';
import type { ErrorCode } from '@/core/types';
import { StaleRecordError, type Repositories } from '../db';

// The boundary between the request-handling services and AI work.
// Services persist state first (a decision is saved before any AI call, technical-description.md §6.8)
// and then hand the outstanding request to a Generation. It answers it later through the repositories:
// completeGeneration / failGeneration for scenes, updateRunning for skeleton jobs.

export interface AiStatus {
  ai: 'UP' | 'DOWN';
  model: string;
}

export interface Generation {
  status(): Promise<AiStatus>;
  listModels(): Promise<string[]>;
  /** Called after a playthrough was saved with a new pending generation request. */
  enqueueScene(playthroughId: string, requestId: string): Promise<void>;
  /** Called after a RUNNING skeleton job was saved. */
  enqueueSkeleton(jobId: string): Promise<void>;
}

const MAX_WRITE_ATTEMPTS = 3;

/**
 * The state is already saved when work is handed to the Generation, so a failure there must not turn
 * the response into an error. The request stays pending and can be retried once the job runner
 * (step 6) marks lost work as FAILED.
 */
export async function handOver(enqueue: () => Promise<void>): Promise<void> {
  try {
    await enqueue();
  } catch (error) {
    const { name, message } = error instanceof Error ? error : { name: 'Error', message: String(error) };
    console.error(`[generation] hand-over failed: ${name}: ${message}`);
  }
}

/** Fails a pending scene request, re-reading on concurrent writes. Stale request ids are ignored by the core. */
export async function failSceneRequest(
  repos: Repositories,
  ctx: DomainContext,
  playthroughId: string,
  requestId: string,
  reason: ErrorCode,
): Promise<void> {
  for (let attempt = 1; attempt <= MAX_WRITE_ATTEMPTS; attempt += 1) {
    const current = await repos.playthroughs.findById(playthroughId);
    if (!current) return;
    const next = failGeneration(ctx, current.record, requestId, reason);
    if (next === current.record) return;
    try {
      await repos.playthroughs.update(next, current.version);
      return;
    } catch (error) {
      if (!(error instanceof StaleRecordError) || attempt === MAX_WRITE_ATTEMPTS) throw error;
    }
  }
}

/**
 * The generation used while no AI provider is configured (until step 5 adds the adapters).
 * Every request fails at once with AI_UNAVAILABLE, the same outcome as an unreachable provider,
 * so the UI shows its normal "AI unavailable" state and offers a retry.
 */
export function createUnavailableGeneration(repos: Repositories, ctx: DomainContext): Generation {
  return {
    async status() {
      return { ai: 'DOWN', model: '' };
    },
    async listModels() {
      return [];
    },
    async enqueueScene(playthroughId, requestId) {
      await failSceneRequest(repos, ctx, playthroughId, requestId, 'AI_UNAVAILABLE');
    },
    async enqueueSkeleton(jobId) {
      await repos.generationJobs.updateRunning(jobId, { status: 'FAILED', error: 'AI_UNAVAILABLE' }, ctx.now());
    },
  };
}
