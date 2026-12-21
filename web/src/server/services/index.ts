import { randomUUID } from 'node:crypto';
import type { DomainContext } from '@/core/playthrough';
import { getRepositories, type Repositories } from '../db';
import { createAdventureService, type AdventureService } from './adventureService';
import { createUnavailableGeneration, type Generation } from './generation';
import { createPlaythroughService, type PlaythroughService } from './playthroughService';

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

/**
 * Services on the shared MongoDB connection. No AI provider is wired in yet (step 5), so generation
 * requests fail with AI_UNAVAILABLE.
 */
export async function getServices(): Promise<Services> {
  const repos = await getRepositories();
  return createServices(repos, createUnavailableGeneration(repos, systemContext));
}
