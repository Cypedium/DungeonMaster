import type { PacingDecision } from '@/core/pacing';
import type { GenerationRequest, NewStoryNode, PlaythroughRecord } from '@/core/playthrough';
import type { Adventure, AdventureConfig } from '@/core/types';

// The AI adapter boundary (technical-description.md §7.1). Adapters are stateless: they get everything
// they need per call and return proposals. Persistence and state transitions stay in the services.

export type AiErrorCode = 'AI_UNAVAILABLE' | 'AI_TIMEOUT' | 'AI_INVALID_RESPONSE';

/** A failed AI call. `message` is for logs and never contains prompts or story content. */
export class AiError extends Error {
  readonly code: AiErrorCode;

  constructor(code: AiErrorCode, message: string) {
    super(message);
    this.name = 'AiError';
    this.code = code;
  }
}

/** Thrown when a skeleton job was cancelled between two steps. */
export class GenerationCancelled extends Error {
  constructor() {
    super('Generation cancelled');
    this.name = 'GenerationCancelled';
  }
}

export interface AiStatus {
  ai: 'UP' | 'DOWN';
  model: string;
}

/** A generated skeleton; the service adds id, schema version and timestamps. */
export type SkeletonDraft = Omit<Adventure, 'id' | 'schemaVersion' | 'createdAt' | 'updatedAt'>;

/**
 * Reports progress before each step (1-based). Resolves to false when the job is no longer running;
 * the adapter then stops by throwing GenerationCancelled.
 */
export type StepReporter = (step: number) => Promise<boolean>;

export interface SceneInput {
  adventure: Adventure;
  playthrough: PlaythroughRecord;
  request: GenerationRequest;
  pacing: PacingDecision;
}

export interface AiAdapter {
  /** Short name for logs, e.g. "fake" or "ollama". */
  readonly name: string;
  status(): Promise<AiStatus>;
  listModels(): Promise<string[]>;
  generateSkeleton(config: AdventureConfig, reportStep: StepReporter): Promise<SkeletonDraft>;
  generateScene(input: SceneInput): Promise<NewStoryNode>;
}
