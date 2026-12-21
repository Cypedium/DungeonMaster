import type { DomainContext } from '../playthrough';
import type { Adventure, AdventureConfig, KeyScene } from '../types';

/** Deterministic ids ("id-1", "id-2", ...) and a manual clock for transition tests. */
export function testContext(start = 1_000): DomainContext & { tick(ms: number): void } {
  let counter = 0;
  let time = start;
  return {
    newId: () => `id-${++counter}`,
    now: () => time,
    tick: (ms: number) => {
      time += ms;
    },
  };
}

export const config = (overrides: Partial<AdventureConfig> = {}): AdventureConfig => ({
  title: 'Test',
  categories: { creatures: ['dragons'] },
  requiredTags: ['dragons'],
  excludedTags: ['undead'],
  notes: '',
  difficulty: 'NORMAL',
  length: 'MEDIUM',
  keySceneCount: 3,
  playerCount: 2,
  ruleNotes: 'T20 under',
  ...overrides,
});

export const keyScene = (order: number, id = `ks${order}`): KeyScene => ({
  id,
  order,
  name: `Plats ${order}`,
  boardLocation: `Plats ${order}`,
  goal: 'Mål',
  description: 'Beskrivning',
  obstacles: [],
  secrets: [],
});

export function adventure(overrides: Partial<Adventure> = {}): Adventure {
  return {
    id: 'adv',
    title: 'Testäventyret',
    hook: 'Krok',
    background: 'Bakgrund',
    conflict: 'Konflikt',
    introText: 'Intro',
    config: config(),
    characterOptions: [
      { id: 'knight', archetype: 'Riddaren', description: 'd', suggestedStrengths: ['Styrka'], rollInstruction: 'r' },
      { id: 'thief', archetype: 'Tjuven', description: 'd', suggestedStrengths: ['Smidighet'], rollInstruction: 'r' },
    ],
    keyScenes: [keyScene(1), keyScene(2), keyScene(3)],
    npcs: [{ id: 'giant', name: 'Jätten', role: 'Hinder', goals: [], secrets: [], initialAttitude: 'WARY' }],
    endings: [
      { id: 'win', kind: 'VICTORY', condition: 'c', text: 't' },
      { id: 'lose', kind: 'DEFEAT', condition: 'c', text: 't' },
    ],
    schemaVersion: 1,
    createdAt: 0,
    updatedAt: 0,
    ...overrides,
  };
}
