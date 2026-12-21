// DTO types shared by the UI, the mock API and the Next.js route handlers.
// They mirror the REST contract in technical-description.md §8.

export type Difficulty = 'EASY' | 'NORMAL' | 'HARD';
export type AdventureLength = 'SHORT' | 'MEDIUM' | 'LONG';
export type NpcAttitude = 'HOSTILE' | 'WARY' | 'NEUTRAL' | 'FRIENDLY' | 'ALLIED';
export type EndingKind = 'VICTORY' | 'COMPROMISE' | 'DEFEAT';

export type ErrorCode =
  | 'VALIDATION_FAILED'
  | 'CONFIG_CONFLICT'
  | 'FORBIDDEN_ORIGIN'
  | 'UNAUTHORIZED'
  | 'ADVENTURE_NOT_FOUND'
  | 'PLAYTHROUGH_NOT_FOUND'
  | 'PLAYTHROUGH_ACTIVE'
  | 'INVALID_TURN_STATE'
  | 'NOTHING_TO_UNDO'
  | 'IDEMPOTENCY_CONFLICT'
  | 'AI_UNAVAILABLE'
  | 'AI_TIMEOUT'
  | 'AI_INVALID_RESPONSE'
  /** Unexpected error: returned by the server with HTTP 500, and used by the client for anything unrecognised. */
  | 'UNKNOWN'
  /** Client-side only: the request never reached the server. */
  | 'NETWORK';

export interface AdventureConfig {
  title: string;
  /** categoryId -> selected tag ids (includes required tags). */
  categories: Record<string, string[]>;
  requiredTags: string[];
  excludedTags: string[];
  notes: string;
  difficulty: Difficulty;
  length: AdventureLength;
  /** Number of key scenes in the skeleton (MIN_KEY_SCENES-MAX_KEY_SCENES). */
  keySceneCount: number;
  playerCount: number;
  ruleNotes: string;
}

export interface CharacterOption {
  id: string;
  archetype: string;
  description: string;
  suggestedStrengths: string[];
  rollInstruction: string;
}

export interface KeyScene {
  id: string;
  order: number;
  name: string;
  boardLocation: string;
  goal: string;
  description: string;
  obstacles: string[];
  secrets: string[];
}

export interface Npc {
  id: string;
  name: string;
  role: string;
  goals: string[];
  secrets: string[];
  initialAttitude: NpcAttitude;
}

export interface Ending {
  id: string;
  kind: EndingKind;
  condition: string;
  text: string;
}

export interface Adventure {
  id: string;
  title: string;
  hook: string;
  background: string;
  conflict: string;
  introText: string;
  config: AdventureConfig;
  characterOptions: CharacterOption[];
  keyScenes: KeyScene[];
  npcs: Npc[];
  endings: Ending[];
  schemaVersion: number;
  createdAt: number;
  updatedAt: number;
}

export type AdventurePatch = Partial<
  Pick<
    Adventure,
    'title' | 'hook' | 'background' | 'conflict' | 'introText' | 'characterOptions' | 'keyScenes' | 'npcs' | 'endings'
  >
>;

export interface AdventureSummary {
  id: string;
  title: string;
  hook: string;
  keySceneCount: number;
  playerCount: number;
  createdAt: number;
}

export type JobStatus = 'RUNNING' | 'COMPLETE' | 'FAILED' | 'CANCELLED';

export interface GenerationJob {
  id: string;
  status: JobStatus;
  /** 1-based index of the step currently running. */
  step: number;
  totalSteps: number;
  adventureId?: string;
  error?: ErrorCode;
}

export type PlaythroughStatus = 'SETUP' | 'ACTIVE' | 'FINISHED' | 'ABANDONED';
export type TurnState = 'GENERATING' | 'AWAITING_DECISION' | 'AWAITING_CHECK' | 'FAILED';
export type NodeType = 'SCENE' | 'COMBAT' | 'ENDING';
export type CheckResult = 'SUCCESS' | 'FAILURE';
export type CombatResult = 'WON' | 'FLED' | 'LOST';

export interface Check {
  who: string;
  ability: string;
  difficulty: Difficulty;
}

export interface ChoiceView {
  id: string;
  label: string;
  check?: Check;
}

export interface StoryNodeView {
  id: string;
  sequence: number;
  type: NodeType;
  keySceneId?: string;
  keySceneName?: string;
  text: string;
  boardInstruction?: string;
  choices: ChoiceView[];
  allowCustom: boolean;
}

export interface PendingCheck extends Check {
  instruction: string;
}

export interface PartyMember {
  seat: number;
  playerName: string;
  characterOptionId?: string;
  customArchetype?: string;
  characterName: string;
}

export interface PartyMemberView extends PartyMember {
  archetype: string;
}

export interface DecisionView {
  id: string;
  nodeId: string;
  choiceId?: string;
  choiceLabel?: string;
  customText?: string;
  checkResult?: CheckResult;
  combatResult?: CombatResult;
}

export interface VisibleNpc {
  id: string;
  name: string;
  attitude: NpcAttitude;
}

export interface VisibleStoryState {
  clues: string[];
  items: string[];
  npcs: VisibleNpc[];
}

export interface KeySceneProgress {
  name: string;
  index: number;
  total: number;
}

export interface PlaythroughView {
  id: string;
  adventureId: string;
  adventureTitle: string;
  status: PlaythroughStatus;
  turnState: TurnState;
  currentNode?: StoryNodeView;
  lastDecision?: DecisionView;
  pendingCheck?: PendingCheck;
  party: PartyMemberView[];
  keyScene?: KeySceneProgress;
  story: VisibleStoryState;
  failureReason?: ErrorCode;
  /** Epoch millis when the current AI generation started. */
  generatingSince?: number;
  canUndo: boolean;
  canRegenerate: boolean;
}

export interface StoryEntry {
  node: StoryNodeView;
  decision?: DecisionView;
}

export interface DecisionRequest {
  nodeId: string;
  choiceId?: string;
  customText?: string;
  checkResult?: CheckResult;
  combatResult?: CombatResult;
}

export interface Health {
  backend: 'UP';
  ai: 'UP' | 'DOWN';
  model: string;
  mock: boolean;
}
