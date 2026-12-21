import { MAX_CHOICES, MAX_ENDINGS, MIN_CHOICES, MIN_ENDINGS } from './limits';
import type { PacingDecision } from './pacing';
import type { AiScene, AiSkeleton } from './schemas';
import type { Adventure, AdventureConfig } from './types';

// Domain validation of AI output after JSON Schema validation (technical-description.md §7.4).
// Each function returns a list of problems; an empty list means valid. The problems are sent
// back to the model in the single repair attempt, so they are short and specific.

/** Dice notation (T20, 2T6, d20) or numeric HP/damage. Mechanics belong to the group's own rules. */
const NUMERIC_MECHANICS = /\b\d*\s?[td](4|6|8|10|12|20|100)\b|\b\d+\s*(hp|kp|hälsopoäng|kroppspoäng|skadepoäng|i skada|skada)\b/i;

export const containsNumericMechanics = (text: string): boolean => NUMERIC_MECHANICS.test(text);

const duplicates = (values: string[]): string[] => [...new Set(values.filter((value, index) => values.indexOf(value) !== index))];

export function validateSkeleton(skeleton: AiSkeleton, config: AdventureConfig): string[] {
  const problems: string[] = [];
  const { keyScenes } = skeleton;

  if (keyScenes.length !== config.keySceneCount) {
    problems.push(`Expected exactly ${config.keySceneCount} key scenes, got ${keyScenes.length}.`);
  }
  const orders = keyScenes.map((scene) => scene.order).sort((a, b) => a - b);
  if (orders.some((order, index) => order !== index + 1)) problems.push('Key scene orders must be 1..n without gaps.');

  const keySceneIds = keyScenes.map((scene) => scene.id);
  for (const id of duplicates(keySceneIds)) problems.push(`Duplicate key scene id "${id}".`);
  for (const scene of keyScenes) {
    for (const target of scene.nextKeySceneIds ?? []) {
      if (!keySceneIds.includes(target)) problems.push(`Key scene "${scene.id}" links to unknown key scene "${target}".`);
    }
  }

  for (const id of duplicates(skeleton.npcs.map((npc) => npc.id))) problems.push(`Duplicate NPC id "${id}".`);

  if (skeleton.characterOptions.length < config.playerCount) {
    problems.push(`Need at least ${config.playerCount} character options, got ${skeleton.characterOptions.length}.`);
  }
  if (skeleton.endings.length < MIN_ENDINGS || skeleton.endings.length > MAX_ENDINGS) {
    problems.push(`Need ${MIN_ENDINGS}-${MAX_ENDINGS} endings, got ${skeleton.endings.length}.`);
  }

  for (const tag of config.requiredTags) {
    if (!skeleton.contentTags.includes(tag)) problems.push(`Required ingredient "${tag}" is missing.`);
  }
  for (const tag of config.excludedTags) {
    if (skeleton.contentTags.includes(tag)) problems.push(`Excluded ingredient "${tag}" is present.`);
  }

  const texts = [skeleton.hook, skeleton.introText, ...keyScenes.map((scene) => scene.description)];
  if (texts.some(containsNumericMechanics)) problems.push('Do not state dice, hit points or damage numbers.');
  return problems;
}

export function validateScene(scene: AiScene, adventure: Adventure, pacing: PacingDecision): string[] {
  const problems: string[] = [];

  if (pacing.finished) return ['The story has already ended.'];

  if (scene.type === 'ENDING') {
    if (!pacing.mayEnd) problems.push('An ending is only allowed in the final key scene.');
    if (scene.choices.length > 0) problems.push('An ENDING node has no choices.');
  } else {
    if (pacing.mustEnd) problems.push('The final key scene is resolved; the next node must be an ENDING.');
    if (!scene.keySceneId || !pacing.allowedKeySceneIds.includes(scene.keySceneId)) {
      problems.push(`keySceneId must be one of: ${pacing.allowedKeySceneIds.join(', ') || '(none)'}.`);
    }
  }

  if (scene.type === 'SCENE' && (scene.choices.length < MIN_CHOICES || scene.choices.length > MAX_CHOICES)) {
    problems.push(`A SCENE needs ${MIN_CHOICES}-${MAX_CHOICES} choices, got ${scene.choices.length}.`);
  }
  if (scene.type === 'COMBAT' && scene.choices.length > 0) problems.push('A COMBAT node has no choices; the group reports the outcome.');
  for (const id of duplicates(scene.choices.map((choice) => choice.id))) problems.push(`Duplicate choice id "${id}".`);

  const npcIds = new Set(adventure.npcs.map((npc) => npc.id));
  const keySceneIds = new Set(adventure.keyScenes.map((keyScene) => keyScene.id));
  for (const change of scene.storyChanges) {
    if (change.op === 'SET_NPC_ATTITUDE' && !npcIds.has(change.npcId)) problems.push(`Unknown NPC "${change.npcId}".`);
    if ((change.op === 'ADD_VISITED' || change.op === 'ADVANCE_KEY_SCENE') && !keySceneIds.has(change.keySceneId)) {
      problems.push(`Unknown key scene "${change.keySceneId}".`);
    }
  }

  const texts = [scene.text, scene.boardInstruction ?? '', ...scene.choices.map((choice) => choice.label)];
  if (texts.some(containsNumericMechanics)) problems.push('Do not state dice, hit points or damage numbers.');
  return problems;
}
