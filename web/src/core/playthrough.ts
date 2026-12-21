import { fail } from './errors';
import { MAX_PARTY_SIZE } from './limits';
import { reduceStoryState, type StoryChange, type StoryState } from './storyState';
import type {
  Adventure,
  Check,
  CheckResult,
  CombatResult,
  DecisionRequest,
  ErrorCode,
  NodeType,
  PartyMember,
  PlaythroughStatus,
  TurnState,
} from './types';

// Playthrough aggregate and its state machine (technical-description.md §6.5-6.7).
// Every transition is a pure function: it validates the current state, returns a new record
// and never mutates its input. Storage (MongoDB or the in-browser mock) and AI calls live outside.

/** Ids and time are injected so transitions stay deterministic in tests. */
export interface DomainContext {
  newId(): string;
  now(): number;
}

export interface ChoiceRecord {
  id: string;
  label: string;
  check?: Check;
}

export interface StoryNodeRecord {
  id: string;
  sequence: number;
  type: NodeType;
  keySceneId?: string;
  text: string;
  boardInstruction?: string;
  choices: ChoiceRecord[];
  storyChanges: StoryChange[];
  /** The decision that led to this node; absent for the opening scene. */
  parentDecisionId?: string;
  /** Regeneration counter; a regenerated node gets the previous variant + 1. */
  variant: number;
  undone: boolean;
  createdAt: number;
  /** Adapter-specific data (e.g. scripted routing for the fake AI). Opaque to the domain. */
  aiMeta?: unknown;
}

export interface DecisionRecord {
  id: string;
  nodeId: string;
  choiceId?: string;
  customText?: string;
  checkResult?: CheckResult;
  combatResult?: CombatResult;
  undone: boolean;
  createdAt: number;
}

/** An outstanding request for the AI to produce the next node. */
export interface GenerationRequest {
  id: string;
  parentDecisionId?: string;
  variant: number;
  requestedAt: number;
}

export interface PlaythroughRecord {
  id: string;
  adventureId: string;
  status: PlaythroughStatus;
  turnState: TurnState;
  party: PartyMember[];
  nodes: StoryNodeRecord[];
  decisions: DecisionRecord[];
  pending?: GenerationRequest;
  failureReason?: ErrorCode;
  createdAt: number;
  updatedAt: number;
}

/** What the AI adapter returns for a generation request. */
export interface NewStoryNode {
  type: NodeType;
  keySceneId?: string;
  text: string;
  boardInstruction?: string;
  choices: ChoiceRecord[];
  storyChanges: StoryChange[];
  aiMeta?: unknown;
}

// ---------------------------------------------------------------- queries

export const liveNodes = (pt: PlaythroughRecord): StoryNodeRecord[] => pt.nodes.filter((node) => !node.undone);
export const liveDecisions = (pt: PlaythroughRecord): DecisionRecord[] => pt.decisions.filter((decision) => !decision.undone);
export const currentNode = (pt: PlaythroughRecord): StoryNodeRecord | undefined => liveNodes(pt).at(-1);
export const decisionOn = (pt: PlaythroughRecord, nodeId: string): DecisionRecord | undefined =>
  liveDecisions(pt).find((decision) => decision.nodeId === nodeId);
export const isInProgress = (pt: PlaythroughRecord): boolean => pt.status === 'SETUP' || pt.status === 'ACTIVE';

/** Story state is never stored; it is replayed from the live nodes. */
export function storyStateOf(pt: PlaythroughRecord): StoryState {
  return reduceStoryState(liveNodes(pt).map((node) => node.storyChanges));
}

// ---------------------------------------------------------------- helpers

function touched(pt: PlaythroughRecord, ctx: DomainContext): PlaythroughRecord {
  const copy = structuredClone(pt);
  copy.updatedAt = ctx.now();
  return copy;
}

function requestGeneration(pt: PlaythroughRecord, ctx: DomainContext, request: Omit<GenerationRequest, 'id' | 'requestedAt'>): void {
  pt.turnState = 'GENERATING';
  pt.failureReason = undefined;
  pt.pending = { ...request, id: ctx.newId(), requestedAt: ctx.now() };
}

function assertActive(pt: PlaythroughRecord, ...allowed: TurnState[]): void {
  if (pt.status !== 'ACTIVE' || !allowed.includes(pt.turnState)) {
    fail('INVALID_TURN_STATE', `Not allowed in ${pt.status}/${pt.turnState}`, 409);
  }
}

// ---------------------------------------------------------------- transitions

/** Creates a playthrough in SETUP. Only one playthrough may be in SETUP or ACTIVE at a time. */
export function createPlaythrough(ctx: DomainContext, adventureId: string, existing: PlaythroughRecord[]): PlaythroughRecord {
  if (existing.some(isInProgress)) fail('PLAYTHROUGH_ACTIVE', 'Another playthrough is in progress', 409);
  const now = ctx.now();
  return {
    id: ctx.newId(),
    adventureId,
    status: 'SETUP',
    turnState: 'AWAITING_DECISION',
    party: [],
    nodes: [],
    decisions: [],
    createdAt: now,
    updatedAt: now,
  };
}

/** Replaces the party during SETUP. `party` must already be schema-validated. */
export function setParty(ctx: DomainContext, pt: PlaythroughRecord, adventure: Adventure, party: PartyMember[]): PlaythroughRecord {
  if (pt.status !== 'SETUP') fail('INVALID_TURN_STATE', 'Party can only be set during setup', 409);
  if (party.length < 1 || party.length > MAX_PARTY_SIZE) fail('VALIDATION_FAILED', `Party must have 1-${MAX_PARTY_SIZE} members`, 400);
  const optionIds = new Set(adventure.characterOptions.map((option) => option.id));
  for (const member of party) {
    if (!member.playerName.trim()) fail('VALIDATION_FAILED', 'Every member needs a player name', 400);
    if (member.characterOptionId ? !optionIds.has(member.characterOptionId) : !member.customArchetype?.trim()) {
      fail('VALIDATION_FAILED', 'Every member needs a known character option or a custom archetype', 400);
    }
  }
  const next = touched(pt, ctx);
  next.party = party.map((member, index) => ({ ...member, seat: index + 1 }));
  return next;
}

/** SETUP -> ACTIVE and requests the opening scene. */
export function startPlaythrough(ctx: DomainContext, pt: PlaythroughRecord): PlaythroughRecord {
  if (pt.status !== 'SETUP') fail('INVALID_TURN_STATE', 'Playthrough already started', 409);
  if (pt.party.length === 0) fail('VALIDATION_FAILED', 'Set the party before starting', 400);
  const next = touched(pt, ctx);
  next.status = 'ACTIVE';
  requestGeneration(next, ctx, { variant: 0 });
  return next;
}

/** Applies a choice, custom text, check result or combat result to the current node. */
export function submitDecision(ctx: DomainContext, pt: PlaythroughRecord, request: DecisionRequest): PlaythroughRecord {
  assertActive(pt, 'AWAITING_DECISION', 'AWAITING_CHECK');
  const next = touched(pt, ctx);
  const node = currentNode(next);
  if (!node || node.id !== request.nodeId) fail('INVALID_TURN_STATE', 'Decision targets a stale node', 409);

  if (next.turnState === 'AWAITING_CHECK') {
    if (!request.checkResult) fail('VALIDATION_FAILED', 'checkResult is required', 400);
    const decision = decisionOn(next, node.id) ?? fail('INVALID_TURN_STATE', 'No decision awaiting a check', 409);
    decision.checkResult = request.checkResult;
    requestGeneration(next, ctx, { parentDecisionId: decision.id, variant: 0 });
    return next;
  }

  const decision: DecisionRecord = { id: ctx.newId(), nodeId: node.id, undone: false, createdAt: ctx.now() };

  if (node.type === 'ENDING') fail('INVALID_TURN_STATE', 'The story has ended', 409);

  if (node.type === 'COMBAT') {
    if (!request.combatResult) fail('VALIDATION_FAILED', 'combatResult is required', 400);
    decision.combatResult = request.combatResult;
  } else if (request.customText !== undefined) {
    const text = request.customText.trim();
    if (!text) fail('VALIDATION_FAILED', 'customText must not be empty', 400);
    decision.customText = text;
  } else {
    const choice = node.choices.find((entry) => entry.id === request.choiceId) ?? fail('VALIDATION_FAILED', 'Unknown choiceId', 400);
    decision.choiceId = choice.id;
    if (choice.check) {
      // The group rolls at the table first; generation waits for the reported result.
      next.decisions.push(decision);
      next.turnState = 'AWAITING_CHECK';
      return next;
    }
  }

  next.decisions.push(decision);
  requestGeneration(next, ctx, { parentDecisionId: decision.id, variant: 0 });
  return next;
}

/** Marks the latest decision (and the node it produced) as undone. Nothing is deleted. */
export function undo(ctx: DomainContext, pt: PlaythroughRecord): PlaythroughRecord {
  if (pt.status === 'ABANDONED' || pt.status === 'SETUP' || pt.turnState === 'GENERATING') {
    fail('INVALID_TURN_STATE', 'Cannot undo right now', 409);
  }
  const next = touched(pt, ctx);
  const decision = liveDecisions(next).at(-1) ?? fail('NOTHING_TO_UNDO', 'No decision to undo', 409);
  decision.undone = true;
  for (const node of next.nodes) {
    if (node.parentDecisionId === decision.id) node.undone = true;
  }
  next.pending = undefined;
  next.failureReason = undefined;
  next.turnState = 'AWAITING_DECISION';
  next.status = 'ACTIVE';
  return next;
}

/** Discards the current undecided node and asks for a new variant of it. */
export function regenerate(ctx: DomainContext, pt: PlaythroughRecord): PlaythroughRecord {
  assertActive(pt, 'AWAITING_DECISION');
  const next = touched(pt, ctx);
  const node = currentNode(next) ?? fail('INVALID_TURN_STATE', 'No scene to regenerate', 409);
  if (decisionOn(next, node.id)) fail('INVALID_TURN_STATE', 'Scene already has a decision', 409);
  node.undone = true;
  requestGeneration(next, ctx, { parentDecisionId: node.parentDecisionId, variant: node.variant + 1 });
  return next;
}

/** Retries a failed generation with the same request (a new request id). */
export function retry(ctx: DomainContext, pt: PlaythroughRecord): PlaythroughRecord {
  assertActive(pt, 'FAILED');
  const pending = pt.pending ?? fail('INVALID_TURN_STATE', 'Nothing to retry', 409);
  const next = touched(pt, ctx);
  requestGeneration(next, ctx, { parentDecisionId: pending.parentDecisionId, variant: pending.variant });
  return next;
}

export function abandon(ctx: DomainContext, pt: PlaythroughRecord): PlaythroughRecord {
  if (!isInProgress(pt)) fail('INVALID_TURN_STATE', 'Playthrough already ended', 409);
  const next = touched(pt, ctx);
  next.status = 'ABANDONED';
  next.pending = undefined;
  return next;
}

/**
 * Stores the AI result for `requestId`. A result for a request that is no longer pending
 * (abandoned, or superseded by a retry) is ignored and the record is returned unchanged.
 */
export function completeGeneration(
  ctx: DomainContext,
  pt: PlaythroughRecord,
  requestId: string,
  result: NewStoryNode,
): PlaythroughRecord {
  if (pt.turnState !== 'GENERATING' || pt.pending?.id !== requestId) return pt;
  const next = touched(pt, ctx);
  const pending = next.pending as GenerationRequest;
  next.nodes.push({
    ...structuredClone(result),
    id: ctx.newId(),
    sequence: next.nodes.length + 1,
    parentDecisionId: pending.parentDecisionId,
    variant: pending.variant,
    undone: false,
    createdAt: ctx.now(),
  });
  next.pending = undefined;
  next.turnState = 'AWAITING_DECISION';
  if (result.type === 'ENDING') next.status = 'FINISHED';
  return next;
}

/** Marks the pending generation as failed; the request is kept so it can be retried. */
export function failGeneration(ctx: DomainContext, pt: PlaythroughRecord, requestId: string, reason: ErrorCode): PlaythroughRecord {
  if (pt.turnState !== 'GENERATING' || pt.pending?.id !== requestId) return pt;
  const next = touched(pt, ctx);
  next.turnState = 'FAILED';
  next.failureReason = reason;
  return next;
}
