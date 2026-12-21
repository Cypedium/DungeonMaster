import { z } from 'zod';
import { fail } from './errors';
import {
  MAX_CHOICES,
  MAX_CUSTOM_TEXT,
  MAX_ENDINGS,
  MAX_KEY_SCENES,
  MAX_PARTY_SIZE,
  MIN_ENDINGS,
  MIN_KEY_SCENES,
  MIN_PARTY_SIZE,
} from './limits';
import type { StoryChange } from './storyState';
import type { AdventureConfig, AdventurePatch, DecisionRequest, PartyMember } from './types';

// Runtime validation for everything that crosses a trust boundary: request bodies and AI output.
// Objects are strict (unknown keys are rejected), which also keeps stray `$`-operators out of MongoDB documents.

// ---------------------------------------------------------------- primitives

const text = (max: number) => z.string().trim().max(max);
const requiredText = (max: number) => z.string().trim().min(1).max(max);
const textList = (maxItems: number, maxLength: number) => z.array(requiredText(maxLength)).max(maxItems);

/** Stable identifiers chosen by the AI or the mock: lowercase letters, digits, `_` and `-`. */
export const slugIdSchema = z.string().regex(/^[a-z0-9][a-z0-9_-]{0,39}$/, 'Invalid id');
const tagIdSchema = z.string().regex(/^[a-z][a-z_]{0,39}$/, 'Invalid tag id');
/** Ingredient category ids from the catalog (client/data/ingredients.ts) are camelCase, e.g. `npcRoles`. */
const categoryIdSchema = z.string().regex(/^[a-z][a-zA-Z_]{0,39}$/, 'Invalid category id');
const entityIdSchema = z.string().trim().min(1).max(100);

export const difficultySchema = z.enum(['EASY', 'NORMAL', 'HARD']);
export const lengthSchema = z.enum(['SHORT', 'MEDIUM', 'LONG']);
export const nodeTypeSchema = z.enum(['SCENE', 'COMBAT', 'ENDING']);
export const checkResultSchema = z.enum(['SUCCESS', 'FAILURE']);
export const combatResultSchema = z.enum(['WON', 'FLED', 'LOST']);
export const npcAttitudeSchema = z.enum(['HOSTILE', 'WARY', 'NEUTRAL', 'FRIENDLY', 'ALLIED']);
export const endingKindSchema = z.enum(['VICTORY', 'COMPROMISE', 'DEFEAT']);

export const checkSchema = z.strictObject({
  who: requiredText(80),
  ability: requiredText(40),
  difficulty: difficultySchema,
});

// ---------------------------------------------------------------- requests

export const adventureConfigSchema = z.strictObject({
  title: text(120),
  categories: z.record(categoryIdSchema, z.array(tagIdSchema).max(30)),
  requiredTags: z.array(tagIdSchema).max(30),
  excludedTags: z.array(tagIdSchema).max(30),
  notes: text(1000),
  difficulty: difficultySchema,
  length: lengthSchema,
  keySceneCount: z.number().int().min(MIN_KEY_SCENES).max(MAX_KEY_SCENES),
  playerCount: z.number().int().min(MIN_PARTY_SIZE).max(MAX_PARTY_SIZE),
  ruleNotes: text(300),
}) satisfies z.ZodType<AdventureConfig>;

export const partyMemberSchema = z
  .strictObject({
    seat: z.number().int().min(1).max(MAX_PARTY_SIZE),
    playerName: requiredText(40),
    characterOptionId: slugIdSchema.optional(),
    customArchetype: text(60).optional(),
    characterName: text(60),
  })
  .refine((member) => Boolean(member.characterOptionId) || Boolean(member.customArchetype), {
    message: 'Every member needs a character option or a custom archetype',
  }) satisfies z.ZodType<PartyMember>;

export const partySchema = z.array(partyMemberSchema).min(MIN_PARTY_SIZE).max(MAX_PARTY_SIZE);

export const decisionRequestSchema = z
  .strictObject({
    nodeId: entityIdSchema,
    choiceId: slugIdSchema.optional(),
    customText: requiredText(MAX_CUSTOM_TEXT).optional(),
    checkResult: checkResultSchema.optional(),
    combatResult: combatResultSchema.optional(),
  })
  .refine(
    (request) =>
      [request.choiceId, request.customText, request.checkResult, request.combatResult].filter((value) => value !== undefined)
        .length === 1,
    { message: 'Exactly one of choiceId, customText, checkResult or combatResult is required' },
  ) satisfies z.ZodType<DecisionRequest>;

// ---------------------------------------------------------------- skeleton parts

export const characterOptionSchema = z.strictObject({
  id: slugIdSchema,
  archetype: requiredText(60),
  description: requiredText(500),
  suggestedStrengths: textList(5, 40),
  rollInstruction: requiredText(300),
});

export const keySceneSchema = z.strictObject({
  id: slugIdSchema,
  order: z.number().int().min(1).max(MAX_KEY_SCENES),
  name: requiredText(80),
  boardLocation: requiredText(80),
  goal: requiredText(300),
  description: requiredText(1000),
  obstacles: textList(10, 200),
  secrets: textList(10, 300),
});

export const npcSchema = z.strictObject({
  id: slugIdSchema,
  name: requiredText(80),
  role: requiredText(80),
  goals: textList(10, 200),
  secrets: textList(10, 300),
  initialAttitude: npcAttitudeSchema,
});

export const endingSchema = z.strictObject({
  id: slugIdSchema,
  kind: endingKindSchema,
  condition: requiredText(300),
  text: requiredText(2000),
});

export const adventurePatchSchema = z.strictObject({
  title: requiredText(120).optional(),
  hook: requiredText(1000).optional(),
  background: requiredText(4000).optional(),
  conflict: requiredText(4000).optional(),
  introText: requiredText(4000).optional(),
  characterOptions: z.array(characterOptionSchema).min(1).max(12).optional(),
  keyScenes: z.array(keySceneSchema).min(MIN_KEY_SCENES).max(MAX_KEY_SCENES).optional(),
  npcs: z.array(npcSchema).max(60).optional(),
  endings: z.array(endingSchema).min(MIN_ENDINGS).max(MAX_ENDINGS).optional(),
}) satisfies z.ZodType<AdventurePatch>;

// ---------------------------------------------------------------- story changes (whitelist)

export const storyChangeSchema = z.discriminatedUnion('op', [
  z.strictObject({ op: z.enum(['ADD_FLAG', 'REMOVE_FLAG']), key: slugIdSchema }),
  z.strictObject({ op: z.literal('ADD_CLUE'), text: requiredText(300) }),
  z.strictObject({ op: z.enum(['ADD_ITEM', 'REMOVE_ITEM']), name: requiredText(80) }),
  z.strictObject({ op: z.literal('SET_NPC_ATTITUDE'), npcId: slugIdSchema, attitude: npcAttitudeSchema }),
  z.strictObject({ op: z.enum(['ADD_VISITED', 'ADVANCE_KEY_SCENE']), keySceneId: slugIdSchema }),
]) satisfies z.ZodType<StoryChange>;

// ---------------------------------------------------------------- AI output (technical-description.md §7.3)

export const aiChoiceSchema = z.strictObject({
  id: slugIdSchema,
  label: requiredText(200),
  check: checkSchema.optional(),
});

export const aiSceneSchema = z.strictObject({
  type: nodeTypeSchema,
  keySceneId: slugIdSchema.optional(),
  text: requiredText(4000),
  boardInstruction: requiredText(300).optional(),
  choices: z.array(aiChoiceSchema).max(MAX_CHOICES),
  allowCustom: z.boolean().optional(),
  storyChanges: z.array(storyChangeSchema).max(20),
});

export const aiSkeletonSchema = z.strictObject({
  title: requiredText(120),
  hook: requiredText(1000),
  background: requiredText(4000),
  conflict: requiredText(4000),
  introText: requiredText(4000),
  characterOptions: z.array(characterOptionSchema.omit({ id: true })).min(1).max(12),
  keyScenes: z.array(keySceneSchema.extend({ nextKeySceneIds: z.array(slugIdSchema).max(5).optional() })).max(MAX_KEY_SCENES),
  npcs: z.array(npcSchema).max(60),
  endings: z.array(endingSchema.omit({ id: true })).max(MAX_ENDINGS),
  contentTags: z.array(tagIdSchema).max(60),
});

export type AiScene = z.infer<typeof aiSceneSchema>;
export type AiSkeleton = z.infer<typeof aiSkeletonSchema>;

// ---------------------------------------------------------------- helpers

/** Short, log-safe description of validation issues (paths and messages only, never the input values). */
export function describeIssues(error: z.ZodError): string {
  return error.issues
    .slice(0, 5)
    .map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`)
    .join('; ');
}

/** Parses untrusted input or throws VALIDATION_FAILED (400). */
export function parseOrFail<T>(schema: z.ZodType<T>, input: unknown, what: string): T {
  const result = schema.safeParse(input);
  if (!result.success) fail('VALIDATION_FAILED', `Invalid ${what}: ${describeIssues(result.error)}`, 400);
  return result.data;
}

/** Validates a generation config, including the required/excluded tag conflict (CONFIG_CONFLICT). */
export function parseAdventureConfig(input: unknown): AdventureConfig {
  const config = parseOrFail(adventureConfigSchema, input, 'adventure config');
  const conflicting = config.requiredTags.filter((tag) => config.excludedTags.includes(tag));
  if (conflicting.length > 0) fail('CONFIG_CONFLICT', `Tags both required and excluded: ${conflicting.join(', ')}`, 400);
  return config;
}
