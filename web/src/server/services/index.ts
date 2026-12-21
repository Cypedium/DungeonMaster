import { randomUUID } from 'node:crypto';
import type { DomainContext } from '@/core/playthrough';
import { createAiAdapter, createSerialQueue, readAiConfig } from '../ai';
import { getRepositories, type Repositories } from '../db';
import { createAdventureService, type AdventureService } from './adventureService';
import { createAiGeneration } from './aiGeneration';
import { createUnavailableGeneration, type Generation } from './generation';
import { createPlaythroughService, type PlaythroughService } from './playthroughService';
import { recoverInterruptedWork, seedDemoAdventures } from './startup';

// Composition root of the server: route handlers get their services from here.

export interface Services {
  adventures: AdventureService;
  playthroughs: PlaythroughService;
}

export const systemContext: DomainContext = { newId: () => randomUUID(), now: () => Date.now() };

export function createServices(repos: Repositories, generation: Generation, ctx: DomainContext = systemContext): Services {
  return {
    adventures: createAdventureService(repos, generation, ctx),
    playthroughs: createPlaythroughService(repos, generation, ctx),
  };
}

/** The generation for AI_PROVIDER: an adapter behind a single-worker queue, or none (every request fails with AI_UNAVAILABLE). */
export function createGeneration(repos: Repositories, ctx: DomainContext = systemContext): Generation {
  const adapter = createAiAdapter(readAiConfig());
  return adapter ? createAiGeneration(repos, ctx, adapter, createSerialQueue(`ai:${adapter.name}`)) : createUnavailableGeneration(repos, ctx);
}

/**
 * Builds the process-wide services once: reads the AI config, marks AI work lost by a restart as
 * FAILED, and seeds the demo adventures (unless SEED_DEMO_ADVENTURES=false). Cached on globalThis so
 * development reloads keep the same queue; a failed start (e.g. MongoDB down) is retried on the next call.
 */
async function startServices(): Promise<Services> {
  const repos = await getRepositories();
  const generation = createGeneration(repos);
  const recovered = await recoverInterruptedWork(repos, systemContext);
  if (recovered.playthroughs + recovered.jobs > 0) {
    console.info(`[startup] Marked interrupted AI work as failed: ${recovered.playthroughs} playthrough(s), ${recovered.jobs} job(s).`);
  }
  if (process.env.SEED_DEMO_ADVENTURES?.trim().toLowerCase() !== 'false') await seedDemoAdventures(repos);
  return createServices(repos, generation);
}

const runtime = globalThis as typeof globalThis & { __adventureMasterServices?: Promise<Services> };

export function getServices(): Promise<Services> {
  if (!runtime.__adventureMasterServices) {
    const starting = startServices();
    runtime.__adventureMasterServices = starting;
    starting.catch(() => {
      if (runtime.__adventureMasterServices === starting) runtime.__adventureMasterServices = undefined;
    });
  }
  return runtime.__adventureMasterServices;
}
