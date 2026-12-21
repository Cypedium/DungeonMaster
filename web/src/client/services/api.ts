import type {
  Adventure,
  AdventureConfig,
  AdventurePatch,
  AdventureSummary,
  DecisionRequest,
  GenerationJob,
  Health,
  PartyMember,
  PlaythroughView,
  StoryEntry,
} from './types';

/**
 * Contract between the UI and the backend.
 * Implemented by the in-browser mock (default) and by the HTTP client for the Next.js route handlers.
 * Mutating playthrough calls take an idempotency key so retries and double clicks are safe.
 */
export interface AdventureMasterApi {
  health(): Promise<Health>;
  /** Starts a browser session with the server's access token (a no-op in the mock). */
  login(token: string): Promise<void>;
  listModels(): Promise<string[]>;

  generateAdventure(config: AdventureConfig): Promise<{ jobId: string }>;
  getGenerationJob(jobId: string): Promise<GenerationJob>;
  cancelGenerationJob(jobId: string): Promise<void>;

  listAdventures(): Promise<AdventureSummary[]>;
  getAdventure(id: string): Promise<Adventure>;
  updateAdventure(id: string, patch: AdventurePatch): Promise<Adventure>;

  createPlaythrough(adventureId: string): Promise<PlaythroughView>;
  /** Returns null when no playthrough is in SETUP or ACTIVE. */
  getCurrentPlaythrough(): Promise<PlaythroughView | null>;
  getPlaythrough(id: string): Promise<PlaythroughView>;
  setParty(id: string, party: PartyMember[], idempotencyKey: string): Promise<PlaythroughView>;
  startPlaythrough(id: string, idempotencyKey: string): Promise<PlaythroughView>;
  submitDecision(id: string, request: DecisionRequest, idempotencyKey: string): Promise<PlaythroughView>;
  undo(id: string, idempotencyKey: string): Promise<PlaythroughView>;
  regenerate(id: string, idempotencyKey: string): Promise<PlaythroughView>;
  retry(id: string, idempotencyKey: string): Promise<PlaythroughView>;
  abandon(id: string, idempotencyKey: string): Promise<PlaythroughView>;
  getStory(id: string): Promise<StoryEntry[]>;
}

/** Fired on window when the server answers UNAUTHORIZED, so the app can show the login screen. */
export const UNAUTHORIZED_EVENT = 'am:unauthorized';

export function newIdempotencyKey(): string {
  return crypto.randomUUID();
}
