import type { AdventureLength } from '../services/types';

// Ingredient catalog for the adventure builder. IDs are stable and sent to the backend;
// Swedish labels live in i18n/sv.ts.

export interface IngredientCategory {
  id: string;
  tags: string[];
}

export const INGREDIENT_CATEGORIES: IngredientCategory[] = [
  { id: 'types', tags: ['exploration', 'mystery', 'treasure_hunt', 'rescue', 'survival', 'intrigue', 'hunt', 'horror'] },
  {
    id: 'settings',
    tags: ['forest', 'wasteland', 'mountains', 'lake', 'ruins', 'underground', 'village', 'city', 'castle', 'swamp', 'islands'],
  },
  { id: 'moods', tags: ['heroic', 'dark', 'humorous', 'mysterious', 'epic', 'subdued'] },
  { id: 'creatures', tags: ['dragons', 'giants', 'bandits', 'trolls', 'undead', 'cultists', 'spirits', 'beasts'] },
  { id: 'npcRoles', tags: ['guide', 'traitor', 'mentor', 'quest_giver', 'rival', 'suspect', 'ally'] },
  {
    id: 'events',
    tags: ['ambush', 'disappearance', 'betrayal', 'curse', 'natural_disaster', 'deadline', 'secret_passage'],
  },
  { id: 'places', tags: ['inn', 'old_tomb', 'temple', 'marketplace', 'watchtower', 'cave', 'library'] },
  { id: 'rewards', tags: ['artifact', 'map', 'key', 'treasure', 'information', 'favor', 'magic_item'] },
  { id: 'challenges', tags: ['combat', 'diplomacy', 'riddles', 'stealth', 'wilderness', 'discovery', 'moral_choice'] },
];

export type TagState = 'SELECTED' | 'REQUIRED' | 'EXCLUDED';

/** Click cycle for an ingredient chip: off → selected → required → excluded → off. */
export function nextTagState(current: TagState | undefined): TagState | undefined {
  switch (current) {
    case undefined:
      return 'SELECTED';
    case 'SELECTED':
      return 'REQUIRED';
    case 'REQUIRED':
      return 'EXCLUDED';
    case 'EXCLUDED':
      return undefined;
  }
}

export const MAX_PLAYERS = 6;

/** Allowed number of key scenes in a generated adventure. */
export const MIN_KEY_SCENES = 3;
export const MAX_KEY_SCENES = 40;

/** Suggested key-scene count for each length preset; the user can adjust it within the limits. */
export const DEFAULT_KEY_SCENES: Record<AdventureLength, number> = { SHORT: 3, MEDIUM: 5, LONG: 8 };

export const clampKeySceneCount = (count: number): number =>
  Math.min(MAX_KEY_SCENES, Math.max(MIN_KEY_SCENES, Math.round(Number.isFinite(count) ? count : MIN_KEY_SCENES)));
