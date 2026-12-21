import { DomainError } from '../errors';
import {
  adventurePatchSchema,
  decisionRequestSchema,
  parseAdventureConfig,
  parseOrFail,
  partySchema,
  storyChangeSchema,
} from '../schemas';
import { INGREDIENT_CATEGORIES } from '@/client/data/ingredients';
import { config } from './fixtures';

const codeOf = (action: () => unknown): string | undefined => {
  try {
    action();
    return undefined;
  } catch (error) {
    return error instanceof DomainError ? error.code : 'OTHER';
  }
};

describe('adventure config', () => {
  it('accepts a valid config and trims text', () => {
    expect(parseAdventureConfig({ ...config(), title: '  Draken  ' }).title).toBe('Draken');
  });

  it.each([2, 41, 7.5])('rejects keySceneCount %p', (keySceneCount) => {
    expect(codeOf(() => parseAdventureConfig({ ...config(), keySceneCount }))).toBe('VALIDATION_FAILED');
  });

  it.each([3, 40])('accepts keySceneCount %p', (keySceneCount) => {
    expect(parseAdventureConfig({ ...config(), keySceneCount }).keySceneCount).toBe(keySceneCount);
  });

  it('rejects player counts outside 1-6', () => {
    expect(codeOf(() => parseAdventureConfig({ ...config(), playerCount: 7 }))).toBe('VALIDATION_FAILED');
  });

  it('reports a tag that is both required and excluded as CONFIG_CONFLICT', () => {
    expect(codeOf(() => parseAdventureConfig({ ...config(), requiredTags: ['dragons'], excludedTags: ['dragons'] }))).toBe(
      'CONFIG_CONFLICT',
    );
  });

  it('accepts every category and tag in the ingredient catalog', () => {
    const categories = Object.fromEntries(INGREDIENT_CATEGORIES.map((category) => [category.id, category.tags]));
    expect(parseAdventureConfig({ ...config(), categories }).categories).toEqual(categories);
  });

  it('rejects category ids that are not plain identifiers', () => {
    expect(codeOf(() => parseAdventureConfig({ ...config(), categories: { $gt: [] } }))).toBe('VALIDATION_FAILED');
    expect(codeOf(() => parseAdventureConfig({ ...config(), categories: { 'a.b': [] } }))).toBe('VALIDATION_FAILED');
  });

  it('rejects unknown keys such as MongoDB operators', () => {
    expect(codeOf(() => parseAdventureConfig({ ...config(), $where: '1' }))).toBe('VALIDATION_FAILED');
  });

  it('does not echo input values in the error message', () => {
    expect.assertions(2);
    const secret = 'x'.repeat(500);
    try {
      parseAdventureConfig({ ...config(), notes: secret + secret + secret });
    } catch (error) {
      expect((error as Error).message).not.toContain(secret);
      expect((error as Error).message).toContain('notes');
    }
  });
});

describe('party and decisions', () => {
  it('requires a character option or a custom archetype', () => {
    expect(partySchema.safeParse([{ seat: 1, playerName: 'Lisa', characterName: '' }]).success).toBe(false);
    expect(partySchema.safeParse([{ seat: 1, playerName: 'Lisa', customArchetype: 'Bard', characterName: '' }]).success).toBe(true);
  });

  it('allows at most six members', () => {
    const member = { seat: 1, playerName: 'P', characterOptionId: 'knight', characterName: '' };
    expect(partySchema.safeParse(Array(7).fill(member)).success).toBe(false);
  });

  it('requires exactly one kind of decision', () => {
    expect(decisionRequestSchema.safeParse({ nodeId: 'n', choiceId: 'talk' }).success).toBe(true);
    expect(decisionRequestSchema.safeParse({ nodeId: 'n' }).success).toBe(false);
    expect(decisionRequestSchema.safeParse({ nodeId: 'n', choiceId: 'talk', checkResult: 'SUCCESS' }).success).toBe(false);
    expect(decisionRequestSchema.safeParse({ nodeId: 'n', customText: 'x'.repeat(301) }).success).toBe(false);
  });

  it('parseOrFail returns parsed data', () => {
    expect(parseOrFail(decisionRequestSchema, { nodeId: 'n', combatResult: 'WON' }, 'decision').combatResult).toBe('WON');
  });
});

describe('story changes and patches', () => {
  it('only accepts whitelisted operations', () => {
    expect(storyChangeSchema.safeParse({ op: 'ADD_FLAG', key: 'met_giant' }).success).toBe(true);
    expect(storyChangeSchema.safeParse({ op: 'SET_HP', value: 3 }).success).toBe(false);
    expect(storyChangeSchema.safeParse({ op: 'SET_NPC_ATTITUDE', npcId: 'giant', attitude: 'ANGRY' }).success).toBe(false);
  });

  it('limits key scenes in a patch to 3-40', () => {
    expect(adventurePatchSchema.safeParse({ title: 'Ny titel' }).success).toBe(true);
    expect(adventurePatchSchema.safeParse({ keyScenes: [] }).success).toBe(false);
  });
});
