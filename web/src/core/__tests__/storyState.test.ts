import { applyStoryChange, EMPTY_STORY_STATE, reduceStoryState } from '../storyState';

describe('story state reducer', () => {
  it('applies every whitelisted operation', () => {
    const state = reduceStoryState([
      [
        { op: 'ADD_FLAG', key: 'a' },
        { op: 'ADD_FLAG', key: 'b' },
        { op: 'REMOVE_FLAG', key: 'a' },
        { op: 'ADD_CLUE', text: 'ledtråd' },
        { op: 'ADD_ITEM', name: 'nyckel' },
        { op: 'ADD_ITEM', name: 'rep' },
        { op: 'REMOVE_ITEM', name: 'rep' },
      ],
      [
        { op: 'SET_NPC_ATTITUDE', npcId: 'giant', attitude: 'FRIENDLY' },
        { op: 'ADD_VISITED', keySceneId: 'lake' },
        { op: 'ADVANCE_KEY_SCENE', keySceneId: 'lake' },
      ],
    ]);
    expect(state).toEqual({
      flags: ['b'],
      clues: ['ledtråd'],
      items: ['nyckel'],
      npcAttitudes: { giant: 'FRIENDLY' },
      visited: ['lake'],
      currentKeySceneId: 'lake',
    });
  });

  it('keeps lists unique and does not mutate the input state', () => {
    const once = applyStoryChange(EMPTY_STORY_STATE, { op: 'ADD_CLUE', text: 'x' });
    const twice = applyStoryChange(once, { op: 'ADD_CLUE', text: 'x' });
    expect(twice.clues).toEqual(['x']);
    expect(EMPTY_STORY_STATE.clues).toEqual([]);
  });
});
