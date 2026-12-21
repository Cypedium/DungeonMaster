import type { DomainContext } from '@/core/playthrough';
import type { Adventure } from '@/core/types';
import { createDragonAdventure, DEFAULT_CONFIG, DEMO_ADVENTURE_ID } from '@/shared/scripted/dragonAdventure';
import { createOathAdventure } from '@/shared/scripted/oathAdventure';
import { isDuplicateKeyError } from '../db/documents';
import type { Repositories } from '../db';
import { failSceneRequest } from './generation';

// One-time tasks when the server first touches the database.

/** The two scripted adventures the mock also ships with ("Draken i bergen", "Drakens sista ed"). */
export const demoAdventures = (): Adventure[] => [createDragonAdventure(DEFAULT_CONFIG, DEMO_ADVENTURE_ID), createOathAdventure()];

/** Inserts the demo adventures that are missing. Edited copies are left alone. Returns how many were added. */
export async function seedDemoAdventures(repos: Repositories): Promise<number> {
  let added = 0;
  for (const adventure of demoAdventures()) {
    if (await repos.adventures.findById(adventure.id)) continue;
    try {
      await repos.adventures.insert(adventure);
      added += 1;
    } catch (error) {
      if (!isDuplicateKeyError(error)) throw error; // another process seeded it first
    }
  }
  return added;
}

/**
 * AI work lives in an in-process queue, so a restart loses it (technical-description.md §6.8):
 * playthroughs still GENERATING become FAILED (the group can retry) and RUNNING jobs become FAILED.
 */
export async function recoverInterruptedWork(repos: Repositories, ctx: DomainContext): Promise<{ playthroughs: number; jobs: number }> {
  const generating = await repos.playthroughs.listGenerating();
  for (const { record } of generating) {
    if (record.pending) await failSceneRequest(repos, ctx, record.id, record.pending.id, 'AI_UNAVAILABLE');
  }
  const jobs = await repos.generationJobs.failAllRunning('AI_UNAVAILABLE', ctx.now());
  return { playthroughs: generating.length, jobs };
}
