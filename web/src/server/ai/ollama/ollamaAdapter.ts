import { z } from 'zod';
import { containsNumericMechanics, validateScene, validateSkeleton } from '@/core/aiValidation';
import type { PacingDecision } from '@/core/pacing';
import { MAX_KEY_SCENES, MIN_KEY_SCENES, SKELETON_BATCH_SIZE, skeletonStepCount } from '@/core/limits';
import type { NewStoryNode } from '@/core/playthrough';
import { aiSceneSchema, aiSkeletonSchema, describeIssues, keySceneSchema, type AiScene, type AiSkeleton } from '@/core/schemas';
import type { AdventureConfig, KeyScene } from '@/core/types';
import { AiError, GenerationCancelled, type AiAdapter, type SceneInput, type SkeletonDraft } from '../adapter';
import type { AiConfig } from '../config';
import { createOllamaClient, hasModel, type ChatMessage, type OllamaClient } from './client';
import { keySceneBatchPrompt, outlinePrompt, premisePrompt, repairMessages, scenePrompt } from './prompts';

// OllamaAdapter (technical-description.md §7): structured output through JSON Schema, then the
// validation pipeline of §7.4 (schema, domain rules, one repair attempt, else AI_INVALID_RESPONSE).

const premiseSchema = aiSkeletonSchema.pick({
  title: true,
  hook: true,
  background: true,
  conflict: true,
  introText: true,
  characterOptions: true,
  npcs: true,
  endings: true,
  contentTags: true,
});
const outlineSchema = z.strictObject({
  keyScenes: z.array(keySceneSchema.pick({ id: true, name: true, goal: true })).min(MIN_KEY_SCENES).max(MAX_KEY_SCENES),
});
const batchSchema = z.strictObject({ keyScenes: z.array(keySceneSchema).min(1).max(SKELETON_BATCH_SIZE) });

type Premise = z.infer<typeof premiseSchema>;
type OutlineEntry = z.infer<typeof outlineSchema>['keyScenes'][number];

const JSON_SCHEMAS = {
  scene: z.toJSONSchema(aiSceneSchema),
  premise: z.toJSONSchema(premiseSchema),
  outline: z.toJSONSchema(outlineSchema),
  batch: z.toJSONSchema(batchSchema),
};

type ObjectJsonSchema = { properties: Record<string, unknown>; required?: string[] } & Record<string, unknown>;

/**
 * The scene JSON Schema narrowed to what pacing allows for this call. Ollama constrains decoding to
 * the `format` schema, so even a small model cannot pick a key scene or node type that
 * validateScene would reject. The validator still runs afterwards (§7.4).
 */
export function sceneJsonSchema(pacing: PacingDecision): object {
  const base = JSON_SCHEMAS.scene as ObjectJsonSchema;
  const types = pacing.mustEnd ? ['ENDING'] : pacing.mayEnd ? ['SCENE', 'COMBAT', 'ENDING'] : ['SCENE', 'COMBAT'];
  const properties: Record<string, unknown> = { ...base.properties, type: { type: 'string', enum: types } };
  const required = [...(base.required ?? [])];
  if (!pacing.mustEnd && pacing.allowedKeySceneIds.length > 0) {
    properties.keySceneId = { type: 'string', enum: pacing.allowedKeySceneIds };
    if (!required.includes('keySceneId')) required.push('keySceneId');
  }
  return { ...base, properties, required };
}

const duplicateIds = (ids: string[]) => [...new Set(ids.filter((id, index) => ids.indexOf(id) !== index))];

/** Converts a validated scene proposal into the node the domain core stores. */
export function toStoryNode(scene: AiScene): NewStoryNode {
  return {
    type: scene.type,
    keySceneId: scene.keySceneId,
    text: scene.text,
    boardInstruction: scene.boardInstruction,
    choices: scene.type === 'SCENE' ? scene.choices.map(({ id, label, check }) => (check ? { id, label, check } : { id, label })) : [],
    storyChanges: scene.storyChanges,
  };
}

/** Builds the stored skeleton: ids for options and endings, key scenes in order. */
export function toSkeletonDraft(config: AdventureConfig, skeleton: AiSkeleton): SkeletonDraft {
  return {
    title: skeleton.title,
    hook: skeleton.hook,
    background: skeleton.background,
    conflict: skeleton.conflict,
    introText: skeleton.introText,
    config: structuredClone(config),
    characterOptions: skeleton.characterOptions.map((option, index) => ({ id: `option-${index + 1}`, ...option })),
    keyScenes: [...skeleton.keyScenes]
      .sort((a, b) => a.order - b.order)
      .map(({ id, order, name, boardLocation, goal, description, obstacles, secrets }): KeyScene => ({
        id,
        order,
        name,
        boardLocation,
        goal,
        description,
        obstacles,
        secrets,
      })),
    npcs: skeleton.npcs,
    endings: skeleton.endings.map((ending, index) => ({ id: `${ending.kind.toLowerCase()}-${index + 1}`, ...ending })),
  };
}

export interface OllamaAdapterOptions {
  config: AiConfig['ollama'];
  /** Injected in tests. */
  client?: OllamaClient;
}

export function createOllamaAdapter({ config, client = createOllamaClient({ baseUrl: config.baseUrl }) }: OllamaAdapterOptions): AiAdapter {
  /** One chat with structured output, validated, with a single repair attempt. */
  async function askJson<T>(
    what: string,
    messages: ChatMessage[],
    schema: z.ZodType<T>,
    jsonSchema: object,
    validate: (value: T) => string[],
    timeoutMs: number,
  ): Promise<T> {
    let conversation = messages;
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      const reply = await client.chat({ model: config.model, messages: conversation, format: jsonSchema, temperature: config.temperature, timeoutMs });
      let problems: string[];
      let value: T | undefined;
      try {
        const parsed = schema.safeParse(JSON.parse(reply));
        if (parsed.success) {
          value = parsed.data;
          problems = validate(parsed.data);
        } else {
          problems = describeIssues(parsed.error).split('; ');
        }
      } catch {
        problems = ['The reply is not valid JSON.'];
      }
      if (problems.length === 0) return value as T;
      if (attempt === 2) {
        // Paths and rule messages only: no story content in logs.
        throw new AiError('AI_INVALID_RESPONSE', `${what} still invalid after repair: ${problems.slice(0, 3).join('; ')}`);
      }
      conversation = repairMessages(messages, reply, problems);
    }
    throw new AiError('AI_INVALID_RESPONSE', `${what} could not be generated`);
  }

  return {
    name: 'ollama',

    async status() {
      try {
        const models = await client.listModels(config.healthTimeoutMs);
        return { ai: hasModel(models, config.model) ? 'UP' : 'DOWN', model: config.model };
      } catch {
        return { ai: 'DOWN', model: config.model };
      }
    },

    listModels: () => client.listModels(config.healthTimeoutMs),

    async generateScene(input: SceneInput) {
      const scene = await askJson(
        'Scene',
        scenePrompt(input),
        aiSceneSchema,
        sceneJsonSchema(input.pacing),
        (value) => validateScene(value, input.adventure, input.pacing),
        config.sceneTimeoutMs,
      );
      return toStoryNode(scene);
    },

    async generateSkeleton(adventureConfig, reportStep) {
      const timeout = config.skeletonStepTimeoutMs;
      let step = 0;
      const nextStep = async () => {
        step += 1;
        if (!(await reportStep(step))) throw new GenerationCancelled();
      };

      // 1. Premise, cast and endings. The skeleton validator runs without key scenes (they come later).
      await nextStep();
      const premise: Premise = await askJson(
        'Premise',
        premisePrompt(adventureConfig),
        premiseSchema,
        JSON_SCHEMAS.premise,
        (value) => validateSkeleton({ ...value, keyScenes: [] }, { ...adventureConfig, keySceneCount: 0 }),
        timeout,
      );

      // 2. Outline: one line per key scene.
      await nextStep();
      const { keyScenes: outline } = await askJson(
        'Outline',
        outlinePrompt(adventureConfig, premise),
        outlineSchema,
        JSON_SCHEMAS.outline,
        (value) => [
          ...(value.keyScenes.length === adventureConfig.keySceneCount
            ? []
            : [`Expected exactly ${adventureConfig.keySceneCount} key scenes, got ${value.keyScenes.length}.`]),
          ...duplicateIds(value.keyScenes.map((entry) => entry.id)).map((id) => `Duplicate key scene id "${id}".`),
        ],
        timeout,
      );

      // 3. Details in batches of SKELETON_BATCH_SIZE, each with the previous batch as context.
      const keyScenes: KeyScene[] = [];
      for (let start = 0; start < outline.length; start += SKELETON_BATCH_SIZE) {
        await nextStep();
        const batch = outline.slice(start, start + SKELETON_BATCH_SIZE).map((entry: OutlineEntry, index) => ({ id: entry.id, order: start + index + 1 }));
        const previous = keyScenes.slice(-SKELETON_BATCH_SIZE).map(({ id, name, description }) => ({ id, name, description }));
        const details = await askJson(
          `Key scenes ${start + 1}-${start + batch.length}`,
          keySceneBatchPrompt(adventureConfig, premise, outline, batch, previous),
          batchSchema,
          JSON_SCHEMAS.batch,
          (value) => {
            const got = value.keyScenes.map((scene) => `${scene.id}#${scene.order}`).join(',');
            const expected = batch.map((entry) => `${entry.id}#${entry.order}`).join(',');
            return [
              ...(got === expected ? [] : [`Return exactly these key scenes in order (id#order): ${expected}.`]),
              ...(value.keyScenes.some((scene) => containsNumericMechanics(scene.description))
                ? ['Do not state dice, hit points or damage numbers.']
                : []),
            ];
          },
          timeout,
        );
        keyScenes.push(...details.keyScenes);
      }
      if (step !== skeletonStepCount(adventureConfig.keySceneCount)) throw new AiError('AI_INVALID_RESPONSE', 'Unexpected number of skeleton steps');

      const skeleton: AiSkeleton = { ...premise, keyScenes };
      const problems = validateSkeleton(skeleton, adventureConfig);
      if (problems.length > 0) throw new AiError('AI_INVALID_RESPONSE', `Skeleton invalid: ${problems.slice(0, 3).join('; ')}`);
      return toSkeletonDraft(adventureConfig, skeleton);
    },
  };
}
