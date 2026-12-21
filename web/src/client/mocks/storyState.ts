import type { NpcAttitude } from '../services/types';

// Mirrors the backend's whitelisted story changes and pure reducer (technical-description.md §6.4).

export type StoryChange =
  | { op: 'ADD_FLAG' | 'REMOVE_FLAG'; key: string }
  | { op: 'ADD_CLUE'; text: string }
  | { op: 'ADD_ITEM' | 'REMOVE_ITEM'; name: string }
  | { op: 'SET_NPC_ATTITUDE'; npcId: string; attitude: NpcAttitude }
  | { op: 'ADD_VISITED' | 'ADVANCE_KEY_SCENE'; keySceneId: string };

export interface StoryState {
  flags: string[];
  clues: string[];
  items: string[];
  /** Only NPCs the group has met have an entry. */
  npcAttitudes: Record<string, NpcAttitude>;
  visited: string[];
  currentKeySceneId?: string;
}

export const EMPTY_STORY_STATE: StoryState = {
  flags: [],
  clues: [],
  items: [],
  npcAttitudes: {},
  visited: [],
};

const addUnique = (list: string[], value: string): string[] => (list.includes(value) ? list : [...list, value]);
const without = (list: string[], value: string): string[] => list.filter((entry) => entry !== value);

export function applyStoryChange(state: StoryState, change: StoryChange): StoryState {
  switch (change.op) {
    case 'ADD_FLAG':
      return { ...state, flags: addUnique(state.flags, change.key) };
    case 'REMOVE_FLAG':
      return { ...state, flags: without(state.flags, change.key) };
    case 'ADD_CLUE':
      return { ...state, clues: addUnique(state.clues, change.text) };
    case 'ADD_ITEM':
      return { ...state, items: addUnique(state.items, change.name) };
    case 'REMOVE_ITEM':
      return { ...state, items: without(state.items, change.name) };
    case 'SET_NPC_ATTITUDE':
      return { ...state, npcAttitudes: { ...state.npcAttitudes, [change.npcId]: change.attitude } };
    case 'ADD_VISITED':
      return { ...state, visited: addUnique(state.visited, change.keySceneId) };
    case 'ADVANCE_KEY_SCENE':
      return { ...state, currentKeySceneId: change.keySceneId };
  }
}

export function reduceStoryState(changeLists: StoryChange[][]): StoryState {
  return changeLists.flat().reduce(applyStoryChange, EMPTY_STORY_STATE);
}
