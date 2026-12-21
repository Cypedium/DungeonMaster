import type { AdventureMasterApi } from '../services/api';
import { ApiError } from '../services/apiError';
import type {
  Adventure,
  AdventureConfig,
  AdventureSummary,
  CheckResult,
  CombatResult,
  DecisionRequest,
  DecisionView,
  Difficulty,
  ErrorCode,
  GenerationJob,
  NodeType,
  PartyMember,
  PartyMemberView,
  PlaythroughStatus,
  PlaythroughView,
  StoryEntry,
  StoryNodeView,
  TurnState,
} from '../services/types';
import { MAX_KEY_SCENES, MIN_KEY_SCENES } from '../data/ingredients';
import { createDragonAdventure, DEFAULT_CONFIG, DEMO_ADVENTURE_ID } from './dragonAdventure';
import {
  IMPROVISED_TEMPLATE_ID,
  INTRO_TEMPLATE_ID,
  REGENERATION_OPENINGS,
  SCENE_TEMPLATES,
  type ChoiceTemplate,
  type CustomRule,
} from './dragonScenes';
import { consumeAiFailure, loadMockSettings } from './mockSettings';
import { createOathAdventure, OATH_ADVENTURE_ID } from './oathAdventure';
import { OATH_INTRO_TEMPLATE_ID, OATH_SCENE_TEMPLATES } from './oathScenes';
import { reduceStoryState, type StoryChange, type StoryState } from './storyState';

// In-browser implementation of the REST contract. State lives in localStorage so reloads
// behave like a persistent backend. AI work is modelled with timestamps (readyAt) instead of
// timers, so a reload in the middle of a generation still completes correctly.

const DB_KEY = 'am.mockDb.v1';
const NETWORK_DELAY_MS = 120;
const SKELETON_STEPS = 5;
const MIN_SKELETON_MS = 2500;
const MAX_PARTY_SIZE = 6;
const MAX_CUSTOM_TEXT = 300;

/** All scripted scenes. Template ids are unique across adventures ("ed" prefix for Drakens sista ed). */
const TEMPLATES = { ...SCENE_TEMPLATES, ...OATH_SCENE_TEMPLATES };

/** Intro template per seeded adventure; generated adventures use the dragon demo graph. */
const INTRO_BY_ADVENTURE: Record<string, string> = { [OATH_ADVENTURE_ID]: OATH_INTRO_TEMPLATE_ID };

const introTemplateFor = (adventureId: string): string => INTRO_BY_ADVENTURE[adventureId] ?? INTRO_TEMPLATE_ID;

interface NodeRecord {
  id: string;
  sequence: number;
  templateId: string;
  type: NodeType;
  keySceneId: string;
  text: string;
  boardInstruction?: string;
  choices: ChoiceTemplate[];
  combatOutcomes?: Record<CombatResult, string>;
  customRules?: CustomRule[];
  customNext?: string;
  storyChanges: StoryChange[];
  parentDecisionId?: string;
  customText?: string;
  returnTo?: string;
  variant: number;
  undone: boolean;
}

interface DecisionRecord {
  id: string;
  nodeId: string;
  choiceId?: string;
  customText?: string;
  checkResult?: CheckResult;
  combatResult?: CombatResult;
  undone: boolean;
}

interface PendingGeneration {
  templateId: string;
  parentDecisionId?: string;
  customText?: string;
  returnTo?: string;
  variant: number;
  startedAt: number;
  /** null once the attempt has failed and is waiting for a retry. */
  readyAt: number | null;
  fail: boolean;
}

interface PlaythroughRecord {
  id: string;
  adventureId: string;
  status: PlaythroughStatus;
  turnState: TurnState;
  party: PartyMember[];
  nodes: NodeRecord[];
  decisions: DecisionRecord[];
  pending?: PendingGeneration;
  failureReason?: ErrorCode;
  createdAt: number;
}

interface JobRecord {
  id: string;
  config: AdventureConfig;
  startedAt: number;
  durationMs: number;
  fail: boolean;
  cancelled: boolean;
  adventureId?: string;
}

interface MockDb {
  adventures: Adventure[];
  jobs: JobRecord[];
  playthroughs: PlaythroughRecord[];
  /** Processed idempotency keys -> serialized payload. */
  idempotency: Record<string, string>;
}

// ---------------------------------------------------------------- persistence

function seedDb(): MockDb {
  return {
    adventures: [createDragonAdventure(DEFAULT_CONFIG, DEMO_ADVENTURE_ID), createOathAdventure()],
    jobs: [],
    playthroughs: [],
    idempotency: {},
  };
}

function loadDb(): MockDb {
  const raw = localStorage.getItem(DB_KEY);
  if (raw) {
    try {
      return withSeedAdventures(JSON.parse(raw) as MockDb);
    } catch {
      // Corrupt mock data: start over with the seed.
    }
  }
  return seedDb();
}

/** Adds seeded adventures that are missing from a DB saved by an older version of the mock. */
function withSeedAdventures(db: MockDb): MockDb {
  if (!db.adventures.some((adventure) => adventure.id === OATH_ADVENTURE_ID)) db.adventures.push(createOathAdventure());
  return db;
}

function saveDb(db: MockDb): void {
  localStorage.setItem(DB_KEY, JSON.stringify(db));
}

export function resetMockDb(): void {
  localStorage.removeItem(DB_KEY);
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Runs an operation against the mock DB. The DB is only saved if the operation does not throw. */
async function call<T>(operation: (db: MockDb) => T): Promise<T> {
  await sleep(NETWORK_DELAY_MS);
  const db = loadDb();
  const result = operation(db);
  saveDb(db);
  return structuredClone(result);
}

function fail(code: ErrorCode, message: string, status: number): never {
  throw new ApiError(code, message, status);
}

/** Returns true if the key was already processed with the same payload (the caller then skips the work). */
function alreadyProcessed(db: MockDb, scope: string, key: string, payload: unknown): boolean {
  const scopedKey = `${scope}:${key}`;
  const serialized = JSON.stringify(payload ?? null);
  const previous = db.idempotency[scopedKey];
  if (previous === undefined) {
    db.idempotency[scopedKey] = serialized;
    return false;
  }
  if (previous !== serialized) fail('IDEMPOTENCY_CONFLICT', 'Idempotency key reused with a different payload', 409);
  return true;
}

// ---------------------------------------------------------------- lookups

function findAdventure(db: MockDb, id: string): Adventure {
  return db.adventures.find((adventure) => adventure.id === id) ?? fail('ADVENTURE_NOT_FOUND', `Adventure ${id} not found`, 404);
}

function findPlaythrough(db: MockDb, id: string): PlaythroughRecord {
  const playthrough = db.playthroughs.find((entry) => entry.id === id) ?? fail('PLAYTHROUGH_NOT_FOUND', `Playthrough ${id} not found`, 404);
  resolvePending(db, playthrough);
  return playthrough;
}

const liveNodes = (pt: PlaythroughRecord) => pt.nodes.filter((node) => !node.undone);
const liveDecisions = (pt: PlaythroughRecord) => pt.decisions.filter((decision) => !decision.undone);
const currentNode = (pt: PlaythroughRecord): NodeRecord | undefined => liveNodes(pt).at(-1);
const decisionOn = (pt: PlaythroughRecord, nodeId: string) => liveDecisions(pt).find((decision) => decision.nodeId === nodeId);

function storyStateOf(pt: PlaythroughRecord): StoryState {
  return reduceStoryState(liveNodes(pt).map((node) => node.storyChanges));
}

function partyView(adventure: Adventure, party: PartyMember[]): PartyMemberView[] {
  return party.map((member) => ({
    ...member,
    archetype:
      adventure.characterOptions.find((option) => option.id === member.characterOptionId)?.archetype ??
      member.customArchetype ??
      '',
  }));
}

function assertTurnState(pt: PlaythroughRecord, ...allowed: TurnState[]): void {
  if (pt.status !== 'ACTIVE' || !allowed.includes(pt.turnState)) {
    fail('INVALID_TURN_STATE', `Not allowed in ${pt.status}/${pt.turnState}`, 409);
  }
}

// ---------------------------------------------------------------- AI simulation

function schedule(pt: PlaythroughRecord, pending: Omit<PendingGeneration, 'startedAt' | 'readyAt' | 'fail'>): void {
  const startedAt = Date.now();
  pt.turnState = 'GENERATING';
  pt.failureReason = undefined;
  pt.pending = {
    ...pending,
    startedAt,
    readyAt: startedAt + loadMockSettings().aiLatencyMs,
    fail: consumeAiFailure(),
  };
}

/** Completes a finished AI generation, either as a new node or as a FAILED turn. */
function resolvePending(db: MockDb, pt: PlaythroughRecord): void {
  const pending = pt.pending;
  if (!pending || pt.turnState !== 'GENERATING' || pending.readyAt === null || Date.now() < pending.readyAt) return;

  if (pending.fail) {
    pt.turnState = 'FAILED';
    pt.failureReason = 'AI_UNAVAILABLE';
    pending.readyAt = null;
    return;
  }

  const adventure = findAdventure(db, pt.adventureId);
  const previous = currentNode(pt);
  const template = TEMPLATES[pending.templateId] ?? TEMPLATES[IMPROVISED_TEMPLATE_ID];
  const scene = template({
    adventure,
    state: storyStateOf(pt),
    party: partyView(adventure, pt.party),
    customText: pending.customText,
    returnTo: pending.returnTo,
    currentKeySceneId: previous?.keySceneId,
  });
  const opening = REGENERATION_OPENINGS[pending.variant % REGENERATION_OPENINGS.length];

  pt.nodes.push({
    id: crypto.randomUUID(),
    sequence: pt.nodes.length + 1,
    templateId: pending.templateId,
    type: scene.type,
    keySceneId: scene.keySceneId,
    text: opening + scene.text,
    boardInstruction: scene.boardInstruction,
    choices: scene.choices,
    combatOutcomes: scene.combatOutcomes,
    customRules: scene.customRules,
    customNext: scene.customNext,
    storyChanges: scene.storyChanges,
    parentDecisionId: pending.parentDecisionId,
    customText: pending.customText,
    returnTo: pending.returnTo,
    variant: pending.variant,
    undone: false,
  });
  pt.pending = undefined;
  pt.turnState = 'AWAITING_DECISION';
  if (scene.type === 'ENDING') pt.status = 'FINISHED';
}

// ---------------------------------------------------------------- views

const DIFFICULTY_TEXT: Record<Difficulty, string> = { EASY: 'Lätt', NORMAL: 'Normal', HARD: 'Svår' };

function checkInstruction(who: string, ability: string, difficulty: Difficulty, ruleNotes: string): string {
  const base = `${who} slår för ${ability} (${DIFFICULTY_TEXT[difficulty]}).`;
  return ruleNotes.trim() ? `${base} Enligt era regler: ${ruleNotes.trim()}` : base;
}

function nodeView(adventure: Adventure, node: NodeRecord): StoryNodeView {
  return {
    id: node.id,
    sequence: node.sequence,
    type: node.type,
    keySceneId: node.keySceneId,
    keySceneName: adventure.keyScenes.find((scene) => scene.id === node.keySceneId)?.name,
    text: node.text,
    boardInstruction: node.boardInstruction,
    choices: node.choices.map(({ id, label, check }) => ({ id, label, check })),
    allowCustom: node.type === 'SCENE',
  };
}

function decisionView(pt: PlaythroughRecord, decision: DecisionRecord): DecisionView {
  const node = pt.nodes.find((entry) => entry.id === decision.nodeId);
  return {
    id: decision.id,
    nodeId: decision.nodeId,
    choiceId: decision.choiceId,
    choiceLabel: node?.choices.find((choice) => choice.id === decision.choiceId)?.label,
    customText: decision.customText,
    checkResult: decision.checkResult,
    combatResult: decision.combatResult,
  };
}

function toView(db: MockDb, pt: PlaythroughRecord): PlaythroughView {
  const adventure = findAdventure(db, pt.adventureId);
  const node = currentNode(pt);
  const state = storyStateOf(pt);
  const lastDecision = liveDecisions(pt).at(-1);
  const keySceneIndex = adventure.keyScenes.findIndex((scene) => scene.id === node?.keySceneId);

  let pendingCheck: PlaythroughView['pendingCheck'];
  if (pt.turnState === 'AWAITING_CHECK' && node) {
    const choiceId = decisionOn(pt, node.id)?.choiceId;
    const check = node.choices.find((choice) => choice.id === choiceId)?.check;
    if (check) {
      pendingCheck = {
        ...check,
        instruction: checkInstruction(check.who, check.ability, check.difficulty, adventure.config.ruleNotes),
      };
    }
  }

  return {
    id: pt.id,
    adventureId: pt.adventureId,
    adventureTitle: adventure.title,
    status: pt.status,
    turnState: pt.turnState,
    currentNode: node ? nodeView(adventure, node) : undefined,
    lastDecision: lastDecision ? decisionView(pt, lastDecision) : undefined,
    pendingCheck,
    party: partyView(adventure, pt.party),
    keyScene:
      keySceneIndex >= 0
        ? { name: adventure.keyScenes[keySceneIndex].name, index: keySceneIndex + 1, total: adventure.keyScenes.length }
        : undefined,
    story: {
      clues: state.clues,
      items: state.items,
      npcs: Object.entries(state.npcAttitudes).map(([id, attitude]) => ({
        id,
        name: adventure.npcs.find((npc) => npc.id === id)?.name ?? id,
        attitude,
      })),
    },
    failureReason: pt.failureReason,
    generatingSince: pt.turnState === 'GENERATING' ? pt.pending?.startedAt : undefined,
    canUndo: pt.turnState !== 'GENERATING' && pt.status !== 'ABANDONED' && liveDecisions(pt).length > 0,
    canRegenerate:
      pt.status === 'ACTIVE' && pt.turnState === 'AWAITING_DECISION' && node !== undefined && !decisionOn(pt, node.id),
  };
}

function summary(adventure: Adventure): AdventureSummary {
  return {
    id: adventure.id,
    title: adventure.title,
    hook: adventure.hook,
    keySceneCount: adventure.keyScenes.length,
    playerCount: adventure.config.playerCount,
    createdAt: adventure.createdAt,
  };
}

// ---------------------------------------------------------------- decisions

function applyDecision(pt: PlaythroughRecord, request: DecisionRequest): void {
  const node = currentNode(pt);
  if (!node || node.id !== request.nodeId) fail('INVALID_TURN_STATE', 'Decision targets a stale node', 409);

  if (pt.turnState === 'AWAITING_CHECK') {
    if (!request.checkResult) fail('VALIDATION_FAILED', 'checkResult is required', 400);
    const decision = decisionOn(pt, node.id) ?? fail('INVALID_TURN_STATE', 'No decision awaiting a check', 409);
    const choice = node.choices.find((entry) => entry.id === decision.choiceId);
    decision.checkResult = request.checkResult;
    const next = request.checkResult === 'SUCCESS' ? choice?.onSuccess : choice?.onFailure;
    schedule(pt, { templateId: next ?? IMPROVISED_TEMPLATE_ID, parentDecisionId: decision.id, variant: 0 });
    return;
  }

  assertTurnState(pt, 'AWAITING_DECISION');
  const decision: DecisionRecord = { id: crypto.randomUUID(), nodeId: node.id, undone: false };

  if (node.type === 'COMBAT') {
    if (!request.combatResult || !node.combatOutcomes) fail('VALIDATION_FAILED', 'combatResult is required', 400);
    decision.combatResult = request.combatResult;
    pt.decisions.push(decision);
    schedule(pt, { templateId: node.combatOutcomes[request.combatResult], parentDecisionId: decision.id, variant: 0 });
    return;
  }

  if (request.customText !== undefined) {
    const text = request.customText.trim();
    if (!text || text.length > MAX_CUSTOM_TEXT) fail('VALIDATION_FAILED', 'customText must be 1-300 characters', 400);
    decision.customText = text;
    pt.decisions.push(decision);
    const rule = node.customRules?.find((entry) => new RegExp(entry.pattern, 'i').test(text));
    const fallback = node.customNext ?? node.choices.find((choice) => choice.next)?.next;
    schedule(
      pt,
      rule
        ? { templateId: rule.next, parentDecisionId: decision.id, variant: 0 }
        : { templateId: IMPROVISED_TEMPLATE_ID, parentDecisionId: decision.id, customText: text, returnTo: fallback, variant: 0 },
    );
    return;
  }

  const choice = node.choices.find((entry) => entry.id === request.choiceId) ?? fail('VALIDATION_FAILED', 'Unknown choiceId', 400);
  decision.choiceId = choice.id;
  pt.decisions.push(decision);
  if (choice.check) {
    pt.turnState = 'AWAITING_CHECK';
    return;
  }
  schedule(pt, { templateId: choice.next ?? IMPROVISED_TEMPLATE_ID, parentDecisionId: decision.id, variant: 0 });
}

function applyUndo(pt: PlaythroughRecord): void {
  if (pt.status === 'ABANDONED' || pt.status === 'SETUP' || pt.turnState === 'GENERATING') {
    fail('INVALID_TURN_STATE', 'Cannot undo right now', 409);
  }
  const decision = liveDecisions(pt).at(-1) ?? fail('NOTHING_TO_UNDO', 'No decision to undo', 409);
  decision.undone = true;
  for (const node of pt.nodes) {
    if (node.parentDecisionId === decision.id) node.undone = true;
  }
  pt.pending = undefined;
  pt.failureReason = undefined;
  pt.turnState = 'AWAITING_DECISION';
  pt.status = 'ACTIVE';
}

// ---------------------------------------------------------------- API

export const mockApi: AdventureMasterApi = {
  health: () =>
    call(() => ({
      backend: 'UP' as const,
      ai: loadMockSettings().aiOnline ? ('UP' as const) : ('DOWN' as const),
      model: 'mock-llm',
      mock: true,
    })),

  listModels: () => call(() => ['mock-llm']),

  generateAdventure: (config) =>
    call((db) => {
      if (config.playerCount < 1 || config.playerCount > MAX_PARTY_SIZE) fail('VALIDATION_FAILED', 'playerCount must be 1-6', 400);
      if (!Number.isInteger(config.keySceneCount) || config.keySceneCount < MIN_KEY_SCENES || config.keySceneCount > MAX_KEY_SCENES) {
        fail('VALIDATION_FAILED', `keySceneCount must be ${MIN_KEY_SCENES}-${MAX_KEY_SCENES}`, 400);
      }
      if (config.requiredTags.some((tag) => config.excludedTags.includes(tag))) {
        fail('CONFIG_CONFLICT', 'A tag cannot be both required and excluded', 400);
      }
      const job: JobRecord = {
        id: crypto.randomUUID(),
        config,
        startedAt: Date.now(),
        durationMs: Math.max(MIN_SKELETON_MS, loadMockSettings().aiLatencyMs * 3),
        fail: consumeAiFailure(),
        cancelled: false,
      };
      db.jobs.push(job);
      return { jobId: job.id };
    }),

  getGenerationJob: (jobId) =>
    call((db): GenerationJob => {
      const job = db.jobs.find((entry) => entry.id === jobId) ?? fail('VALIDATION_FAILED', 'Unknown job', 404);
      const base = { id: job.id, totalSteps: SKELETON_STEPS };
      if (job.cancelled) return { ...base, status: 'CANCELLED', step: 0 };

      const elapsed = Date.now() - job.startedAt;
      if (elapsed < job.durationMs) {
        return { ...base, status: 'RUNNING', step: Math.min(SKELETON_STEPS, Math.floor((elapsed / job.durationMs) * SKELETON_STEPS) + 1) };
      }
      if (job.fail) return { ...base, status: 'FAILED', step: SKELETON_STEPS, error: 'AI_UNAVAILABLE' };
      if (!job.adventureId) {
        const adventure = createDragonAdventure(job.config);
        db.adventures.unshift(adventure);
        job.adventureId = adventure.id;
      }
      return { ...base, status: 'COMPLETE', step: SKELETON_STEPS, adventureId: job.adventureId };
    }),

  cancelGenerationJob: (jobId) =>
    call((db) => {
      const job = db.jobs.find((entry) => entry.id === jobId);
      if (job && !job.adventureId) job.cancelled = true;
    }),

  listAdventures: () => call((db) => db.adventures.map(summary)),

  getAdventure: (id) => call((db) => findAdventure(db, id)),

  updateAdventure: (id, patch) =>
    call((db) => {
      const adventure = findAdventure(db, id);
      Object.assign(adventure, structuredClone(patch), { updatedAt: Date.now() });
      return adventure;
    }),

  createPlaythrough: (adventureId) =>
    call((db) => {
      findAdventure(db, adventureId);
      if (db.playthroughs.some((pt) => pt.status === 'SETUP' || pt.status === 'ACTIVE')) {
        fail('PLAYTHROUGH_ACTIVE', 'Another playthrough is in progress', 409);
      }
      const playthrough: PlaythroughRecord = {
        id: crypto.randomUUID(),
        adventureId,
        status: 'SETUP',
        turnState: 'AWAITING_DECISION',
        party: [],
        nodes: [],
        decisions: [],
        createdAt: Date.now(),
      };
      db.playthroughs.push(playthrough);
      return toView(db, playthrough);
    }),

  getCurrentPlaythrough: () =>
    call((db) => {
      const current = db.playthroughs.find((pt) => pt.status === 'SETUP' || pt.status === 'ACTIVE');
      if (!current) return null;
      resolvePending(db, current);
      return toView(db, current);
    }),

  getPlaythrough: (id) => call((db) => toView(db, findPlaythrough(db, id))),

  setParty: (id, party, key) =>
    call((db) => {
      const pt = findPlaythrough(db, id);
      if (!alreadyProcessed(db, `party:${id}`, key, party)) {
        if (pt.status !== 'SETUP') fail('INVALID_TURN_STATE', 'Party can only be set during setup', 409);
        if (party.length < 1 || party.length > MAX_PARTY_SIZE) fail('VALIDATION_FAILED', 'Party must have 1-6 members', 400);
        if (party.some((member) => !member.playerName.trim() || (!member.characterOptionId && !member.customArchetype?.trim()))) {
          fail('VALIDATION_FAILED', 'Every member needs a player name and a character', 400);
        }
        pt.party = party.map((member, index) => ({ ...member, seat: index + 1 }));
      }
      return toView(db, pt);
    }),

  startPlaythrough: (id, key) =>
    call((db) => {
      const pt = findPlaythrough(db, id);
      if (!alreadyProcessed(db, `start:${id}`, key, null)) {
        if (pt.status !== 'SETUP') fail('INVALID_TURN_STATE', 'Playthrough already started', 409);
        if (pt.party.length === 0) fail('VALIDATION_FAILED', 'Set the party before starting', 400);
        pt.status = 'ACTIVE';
        schedule(pt, { templateId: introTemplateFor(pt.adventureId), variant: 0 });
      }
      return toView(db, pt);
    }),

  submitDecision: (id, request, key) =>
    call((db) => {
      const pt = findPlaythrough(db, id);
      if (!alreadyProcessed(db, `decision:${id}`, key, request)) applyDecision(pt, request);
      return toView(db, pt);
    }),

  undo: (id, key) =>
    call((db) => {
      const pt = findPlaythrough(db, id);
      if (!alreadyProcessed(db, `undo:${id}`, key, null)) applyUndo(pt);
      return toView(db, pt);
    }),

  regenerate: (id, key) =>
    call((db) => {
      const pt = findPlaythrough(db, id);
      if (!alreadyProcessed(db, `regenerate:${id}`, key, null)) {
        assertTurnState(pt, 'AWAITING_DECISION');
        const node = currentNode(pt) ?? fail('INVALID_TURN_STATE', 'No scene to regenerate', 409);
        if (decisionOn(pt, node.id)) fail('INVALID_TURN_STATE', 'Scene already has a decision', 409);
        node.undone = true;
        schedule(pt, {
          templateId: node.templateId,
          parentDecisionId: node.parentDecisionId,
          customText: node.customText,
          returnTo: node.returnTo,
          variant: node.variant + 1,
        });
      }
      return toView(db, pt);
    }),

  retry: (id, key) =>
    call((db) => {
      const pt = findPlaythrough(db, id);
      if (!alreadyProcessed(db, `retry:${id}`, key, null)) {
        assertTurnState(pt, 'FAILED');
        const pending = pt.pending ?? fail('INVALID_TURN_STATE', 'Nothing to retry', 409);
        schedule(pt, pending);
      }
      return toView(db, pt);
    }),

  abandon: (id, key) =>
    call((db) => {
      const pt = findPlaythrough(db, id);
      if (!alreadyProcessed(db, `abandon:${id}`, key, null)) {
        if (pt.status === 'FINISHED' || pt.status === 'ABANDONED') fail('INVALID_TURN_STATE', 'Playthrough already ended', 409);
        pt.status = 'ABANDONED';
        pt.pending = undefined;
      }
      return toView(db, pt);
    }),

  getStory: (id) =>
    call((db): StoryEntry[] => {
      const pt = findPlaythrough(db, id);
      const adventure = findAdventure(db, pt.adventureId);
      return liveNodes(pt).map((node) => {
        const decision = decisionOn(pt, node.id);
        return { node: nodeView(adventure, node), decision: decision ? decisionView(pt, decision) : undefined };
      });
    }),
};
