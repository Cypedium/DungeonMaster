import { skeletonStepCount } from '@/core/limits';
import type { AdventureConfig } from '@/core/types';
import { createDragonAdventure } from '@/shared/scripted/dragonAdventure';
import { scriptedScene } from '@/shared/scripted/scriptedScene';
import { GenerationCancelled, type AiAdapter, type SkeletonDraft } from './adapter';

// FakeAiAdapter (technical-description.md §7.1): deterministic output from the scripted scenes that
// the in-browser mock also uses. Every generated skeleton is the dragon demo ("Draken i bergen"), and
// scenes follow the scripted graphs of the seeded adventures. For development and tests without an LLM.

const sleep = (ms: number) => (ms > 0 ? new Promise<void>((resolve) => setTimeout(resolve, ms)) : Promise.resolve());

export function createFakeAdapter(latencyMs: number): AiAdapter {
  return {
    name: 'fake',

    async status() {
      return { ai: 'UP', model: 'fake-scripted' };
    },

    async listModels() {
      return ['fake-scripted'];
    },

    async generateSkeleton(config: AdventureConfig, reportStep): Promise<SkeletonDraft> {
      const steps = skeletonStepCount(config.keySceneCount);
      for (let step = 1; step <= steps; step += 1) {
        if (!(await reportStep(step))) throw new GenerationCancelled();
        await sleep(latencyMs / 2);
      }
      const { title, hook, background, conflict, introText, characterOptions, keyScenes, npcs, endings } = createDragonAdventure(config);
      return { title, hook, background, conflict, introText, config: structuredClone(config), characterOptions, keyScenes, npcs, endings };
    },

    async generateScene({ adventure, playthrough, request }) {
      await sleep(latencyMs);
      return scriptedScene(adventure, playthrough, request);
    },
  };
}
