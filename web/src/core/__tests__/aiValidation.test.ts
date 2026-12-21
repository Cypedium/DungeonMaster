import { containsNumericMechanics, validateScene, validateSkeleton } from '../aiValidation';
import { decidePacing } from '../pacing';
import type { AiScene, AiSkeleton } from '../schemas';
import { adventure, config, keyScene } from './fixtures';

const skeleton = (overrides: Partial<AiSkeleton> = {}): AiSkeleton => ({
  title: 'Draken',
  hook: 'Krok',
  background: 'Bakgrund',
  conflict: 'Konflikt',
  introText: 'Intro',
  characterOptions: [
    { archetype: 'Riddaren', description: 'd', suggestedStrengths: [], rollInstruction: 'r' },
    { archetype: 'Tjuven', description: 'd', suggestedStrengths: [], rollInstruction: 'r' },
  ],
  keyScenes: [keyScene(1), keyScene(2), keyScene(3)],
  npcs: [],
  endings: [
    { kind: 'VICTORY', condition: 'c', text: 't' },
    { kind: 'DEFEAT', condition: 'c', text: 't' },
  ],
  contentTags: ['dragons'],
  ...overrides,
});

describe('skeleton validation', () => {
  it('accepts a skeleton that matches the config', () => {
    expect(validateSkeleton(skeleton(), config())).toEqual([]);
  });

  it('requires exactly the chosen number of key scenes, up to 40', () => {
    const forty = Array.from({ length: 40 }, (_, index) => keyScene(index + 1));
    expect(validateSkeleton(skeleton({ keyScenes: forty }), config({ keySceneCount: 40 }))).toEqual([]);
    expect(validateSkeleton(skeleton(), config({ keySceneCount: 5 }))).toContain('Expected exactly 5 key scenes, got 3.');
  });

  it('reports ingredient, ordering, reference and count problems', () => {
    const problems = validateSkeleton(
      skeleton({
        keyScenes: [keyScene(1), { ...keyScene(3), id: 'ks1', nextKeySceneIds: ['nowhere'] } as never, keyScene(4)],
        npcs: [
          { id: 'a', name: 'A', role: 'r', goals: [], secrets: [], initialAttitude: 'WARY' },
          { id: 'a', name: 'B', role: 'r', goals: [], secrets: [], initialAttitude: 'WARY' },
        ],
        characterOptions: [],
        endings: [],
        contentTags: ['undead'],
        hook: 'Draken gör 2T6 skada',
      }),
      config(),
    );
    expect(problems).toEqual(
      expect.arrayContaining([
        'Key scene orders must be 1..n without gaps.',
        'Duplicate key scene id "ks1".',
        'Key scene "ks1" links to unknown key scene "nowhere".',
        'Duplicate NPC id "a".',
        'Need at least 2 character options, got 0.',
        'Need 2-3 endings, got 0.',
        'Required ingredient "dragons" is missing.',
        'Excluded ingredient "undead" is present.',
        'Do not state dice, hit points or damage numbers.',
      ]),
    );
  });
});

describe('scene validation', () => {
  const adv = adventure();
  const scene = (overrides: Partial<AiScene> = {}): AiScene => ({
    type: 'SCENE',
    keySceneId: 'ks1',
    text: 'Vill ni prata med jätten?',
    choices: [
      { id: 'talk', label: 'Prata' },
      { id: 'paddle', label: 'Paddla' },
    ],
    storyChanges: [],
    ...overrides,
  });
  const nodes = (...ids: string[]) => ids.map((keySceneId) => ({ type: 'SCENE' as const, keySceneId }));

  it('accepts a scene that follows the pacing', () => {
    expect(validateScene(scene(), adv, decidePacing(adv.keyScenes, 'MEDIUM', []))).toEqual([]);
  });

  it('enforces pacing, endings and choice counts', () => {
    const start = decidePacing(adv.keyScenes, 'MEDIUM', []);
    expect(validateScene(scene({ keySceneId: 'ks3' }), adv, start)).toEqual(['keySceneId must be one of: ks1.']);
    expect(validateScene(scene({ type: 'ENDING', choices: [] }), adv, start)).toEqual(['An ending is only allowed in the final key scene.']);
    expect(validateScene(scene({ choices: [{ id: 'a', label: 'A' }] }), adv, start)).toEqual(['A SCENE needs 2-4 choices, got 1.']);
    expect(validateScene(scene({ type: 'COMBAT' }), adv, start)).toContain('A COMBAT node has no choices; the group reports the outcome.');

    const exhausted = decidePacing(adv.keyScenes, 'SHORT', nodes('ks1', 'ks2', 'ks3', 'ks3'));
    expect(validateScene(scene({ keySceneId: 'ks3' }), adv, exhausted)).toContain(
      'The final key scene is resolved; the next node must be an ENDING.',
    );
    expect(validateScene(scene({ type: 'ENDING', keySceneId: 'ks3', choices: [] }), adv, exhausted)).toEqual([]);
    expect(validateScene(scene({ type: 'ENDING', choices: [{ id: 'a', label: 'A' }] }), adv, exhausted)).toContain(
      'An ENDING node has no choices.',
    );

    const finished = decidePacing(adv.keyScenes, 'SHORT', [...nodes('ks1'), { type: 'ENDING', keySceneId: 'ks1' }]);
    expect(validateScene(scene(), adv, finished)).toEqual(['The story has already ended.']);
  });

  it('checks story change references, duplicate choices and numeric mechanics', () => {
    const problems = validateScene(
      scene({
        choices: [
          { id: 'a', label: 'Slå T20' },
          { id: 'a', label: 'B' },
        ],
        storyChanges: [
          { op: 'SET_NPC_ATTITUDE', npcId: 'dragon', attitude: 'HOSTILE' },
          { op: 'ADD_VISITED', keySceneId: 'moon' },
        ],
      }),
      adv,
      decidePacing(adv.keyScenes, 'MEDIUM', []),
    );
    expect(problems).toEqual([
      'Duplicate choice id "a".',
      'Unknown NPC "dragon".',
      'Unknown key scene "moon".',
      'Do not state dice, hit points or damage numbers.',
    ]);
  });

  it.each([
    ['Slå T20 under Styrka', true],
    ['Draken tar 5 hp', true],
    ['Ni tar 3 i skada', true],
    ['Rulla 2d6', true],
    ['Tre troll står vid bron', false],
    ['Kapitel 20 börjar', false],
  ])('numeric mechanics in %p -> %p', (text, expected) => {
    expect(containsNumericMechanics(text)).toBe(expected);
  });
});
