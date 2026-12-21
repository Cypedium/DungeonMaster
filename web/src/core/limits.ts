import type { AdventureLength } from './types';

// Product limits shared by the UI, the mock API and the server (PRD §7, technical-description.md §6.3).

export const MIN_PARTY_SIZE = 1;
export const MAX_PARTY_SIZE = 6;

/** Allowed number of key scenes in an adventure skeleton. */
export const MIN_KEY_SCENES = 3;
export const MAX_KEY_SCENES = 40;

/** Key scenes the AI details per call when building a large skeleton. */
export const SKELETON_BATCH_SIZE = 8;

/** Suggested key-scene count for each length preset; the user can adjust it within the limits. */
export const DEFAULT_KEY_SCENES: Record<AdventureLength, number> = { SHORT: 3, MEDIUM: 5, LONG: 8 };

/** Intermediate scenes allowed between two key scenes before the next key scene is required. */
export const MAX_INTERMEDIATE_SCENES: Record<AdventureLength, number> = { SHORT: 1, MEDIUM: 2, LONG: 3 };

export const MAX_CUSTOM_TEXT = 300;
export const MIN_CHOICES = 2;
export const MAX_CHOICES = 4;
export const MIN_ENDINGS = 2;
export const MAX_ENDINGS = 3;

export const clampKeySceneCount = (count: number): number =>
  Math.min(MAX_KEY_SCENES, Math.max(MIN_KEY_SCENES, Math.round(Number.isFinite(count) ? count : MIN_KEY_SCENES)));

/**
 * Steps in a skeleton generation job (technical-description.md §7.2): premise and cast, the
 * key-scene outline, then the key-scene details in batches of SKELETON_BATCH_SIZE.
 */
export const skeletonStepCount = (keySceneCount: number): number => 2 + Math.ceil(keySceneCount / SKELETON_BATCH_SIZE);
