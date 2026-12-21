import { mockApi as api, resetMockDb } from '../mockApi';
import { saveMockSettings } from '../mockSettings';
import { createOathAdventure, OATH_ADVENTURE_ID } from '@/shared/scripted/oathAdventure';
import { OATH_SCENE_TEMPLATES } from '@/shared/scripted/oathScenes';
import { SCENE_TEMPLATES, type SceneContext, type TemplateFn } from '@/shared/scripted/dragonScenes';
import { createDragonAdventure, DEFAULT_CONFIG, DEMO_ADVENTURE_ID } from '@/shared/scripted/dragonAdventure';
import type { Adventure, AdventureConfig, DecisionRequest, NpcAttitude, PlaythroughView } from '@/core/types';

// Plays the scripted adventures end to end through the mock API, which runs on the shared domain core.

// ---------------------------------------------------------------- environment

const storage = new Map<string, string>();
Object.assign(globalThis, {
  localStorage: {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => void storage.set(key, String(value)),
    removeItem: (key: string) => void storage.delete(key),
  },
});

let clock = 1_800_000_000_000;
let keyCounter = 0;
const key = () => `key-${++keyCounter}`;

beforeAll(() => {
  // Simulated network delay and AI latency resolve immediately; time only moves when a test advances it.
  jest.spyOn(globalThis, 'setTimeout').mockImplementation(((callback: () => void) => {
    queueMicrotask(callback);
    return 0;
  }) as unknown as typeof setTimeout);
  jest.spyOn(Date, 'now').mockImplementation(() => clock);
});

beforeEach(() => {
  storage.clear();
  resetMockDb();
  saveMockSettings({ aiLatencyMs: 0, aiOnline: true, failNextAiCall: false });
});

afterAll(() => jest.restoreAllMocks());

// ---------------------------------------------------------------- helpers

async function settled(id: string): Promise<PlaythroughView> {
  const view = await api.getPlaythrough(id);
  if (view.turnState === 'GENERATING') throw new Error('Generation did not resolve');
  return view;
}

async function decide(id: string, request: Omit<DecisionRequest, 'nodeId'>): Promise<PlaythroughView> {
  const view = await api.getPlaythrough(id);
  await api.submitDecision(id, { nodeId: view.currentNode!.id, ...request } as DecisionRequest, key());
  return settled(id);
}

async function startAdventure(adventureId: string): Promise<PlaythroughView> {
  const pt = await api.createPlaythrough(adventureId);
  const option = adventureId === OATH_ADVENTURE_ID ? 'smith' : 'knight';
  await api.setParty(
    pt.id,
    [
      { seat: 1, playerName: 'Lisa', characterOptionId: option, characterName: 'Mira' },
      { seat: 2, playerName: 'Kim', customArchetype: 'Bard', characterName: '' },
    ],
    key(),
  );
  await api.startPlaythrough(pt.id, key());
  return settled(pt.id);
}

const codeOf = async (promise: Promise<unknown>) => promise.then(() => undefined, (error: { code?: string }) => error.code);

let seed = 42;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const pick = <T,>(list: T[]): T => list[Math.floor(random() * list.length)];

type Strategy = (view: PlaythroughView) => Omit<DecisionRequest, 'nodeId'>;

async function playToEnd(adventureId: string, strategy: Strategy) {
  let view = await startAdventure(adventureId);
  const keySceneIndices: number[] = [];
  for (let step = 0; step < 300; step++) {
    if (view.turnState === 'FAILED') throw new Error('Unexpected FAILED turn');
    keySceneIndices.push(view.keyScene?.index ?? -1);
    if (view.currentNode?.type === 'ENDING') return { view, keySceneIndices };
    view = await decide(view.id, strategy(view));
  }
  throw new Error('No ending within 300 decisions');
}

const ATTITUDES: NpcAttitude[] = ['HOSTILE', 'WARY', 'NEUTRAL', 'FRIENDLY', 'ALLIED'];

// ---------------------------------------------------------------- scripted graphs

describe.each([
  ['Drakens sista ed', createOathAdventure(), OATH_SCENE_TEMPLATES],
  ['Draken i bergen', createDragonAdventure(DEFAULT_CONFIG, DEMO_ADVENTURE_ID), SCENE_TEMPLATES],
] as Array<[string, Adventure, Record<string, TemplateFn>]>)('scene graph: %s', (_name, adventure, templates) => {
  it('every reference resolves, every scene has a custom-choice fallback and uses a known key scene', () => {
    const keySceneIds = new Set(adventure.keyScenes.map((scene) => scene.id));
    const npcIds = new Set(adventure.npcs.map((npc) => npc.id));
    for (const [id, template] of Object.entries(templates)) {
      for (let variant = 0; variant < 40; variant++) {
        const npcAttitudes = Object.fromEntries([...npcIds].filter(() => random() < 0.7).map((npc) => [npc, pick(ATTITUDES)]));
        const ctx: SceneContext = {
          adventure,
          state: { flags: [], clues: [], items: [], npcAttitudes: variant === 0 ? {} : npcAttitudes, visited: [] },
          party: [{ seat: 1, playerName: 'Lisa', characterName: 'Mira', archetype: 'Smeden' }],
          customText: 'test',
          returnTo: Object.keys(templates)[0],
          currentKeySceneId: adventure.keyScenes[0].id,
        };
        const scene = template(ctx);
        expect(keySceneIds.has(scene.keySceneId)).toBe(true);
        const refs = [
          ...scene.choices.flatMap((choice) => (choice.check ? [choice.onSuccess, choice.onFailure] : [choice.next])),
          ...Object.values(scene.combatOutcomes ?? {}),
          ...(scene.customRules ?? []).map((rule) => rule.next),
          ...(scene.type === 'SCENE' ? [scene.customNext ?? scene.choices.find((choice) => choice.next)?.next] : []),
        ];
        for (const ref of refs) {
          if (!ref || !templates[ref]) throw new Error(`${id}: dangling reference ${String(ref)}`);
        }
        for (const change of scene.storyChanges) {
          if (change.op === 'SET_NPC_ATTITUDE' && !npcIds.has(change.npcId)) throw new Error(`${id}: unknown NPC ${change.npcId}`);
        }
        if (scene.type === 'SCENE') expect(scene.choices.length).toBeGreaterThan(0);
        if (scene.type === 'ENDING') expect(scene.choices).toHaveLength(0);
      }
    }
  });
});

// ---------------------------------------------------------------- Drakens sista ed

describe('Drakens sista ed via the mock API', () => {
  const PREFERRED = ['inn', 'ash', 'leave', 'ask', 'follow', 'break', 'back', 'trust', 'truth', 'invite', 'paint', 'shell', 'help', 'bell', 'place', 'careful', 'oath', 'persuade', 'in', 'talk', 'answer', 'together', 'box', 'passage', 'nacre', 'plan', 'wait', 'evidence', 'crack', 'tower', 'machine', 'scale', 'share', 'teach'];
  const golden: Strategy = (view) => {
    if (view.turnState === 'AWAITING_CHECK') return { checkResult: 'SUCCESS' };
    if (view.currentNode!.type === 'COMBAT') return { combatResult: 'WON' };
    const ids = view.currentNode!.choices.map((choice) => choice.id);
    return { choiceId: PREFERRED.find((id) => ids.includes(id)) ?? ids[0] };
  };

  it('is seeded with 20 key scenes', async () => {
    const summary = (await api.listAdventures()).find((entry) => entry.id === OATH_ADVENTURE_ID);
    expect(summary).toMatchObject({ title: 'Drakens sista ed', keySceneCount: 20 });
  });

  it('the cooperative path visits all 20 key scenes in order and ends in victory', async () => {
    const { view, keySceneIndices } = await playToEnd(OATH_ADVENTURE_ID, golden);
    expect([...new Set(keySceneIndices)]).toEqual(Array.from({ length: 20 }, (_, index) => index + 1));
    expect(view.status).toBe('FINISHED');
    expect(view.keyScene).toMatchObject({ index: 20, total: 20 });
    expect(view.currentNode!.text).toMatch(/^Den nya eden håller/);
    const story = await api.getStory(view.id);
    expect(story[0].node.text).toContain('Mira och Kim');
  });

  it('random playthroughs always reach one of the three endings without going backwards', async () => {
    const randomStrategy: Strategy = (view) => {
      if (view.turnState === 'AWAITING_CHECK') return { checkResult: random() < 0.6 ? 'SUCCESS' : 'FAILURE' };
      if (view.currentNode!.type === 'COMBAT') return { combatResult: pick(['WON', 'WON', 'FLED', 'LOST'] as const) };
      if (random() < 0.08) return { customText: pick(['Vi delar bördan tillsammans', 'Vi dansar en jig']) };
      return { choiceId: pick(view.currentNode!.choices).id };
    };
    const endings = new Set<string>();
    for (let run = 0; run < 60; run++) {
      storage.clear();
      saveMockSettings({ aiLatencyMs: 0, aiOnline: true, failNextAiCall: false });
      const { view, keySceneIndices } = await playToEnd(OATH_ADVENTURE_ID, randomStrategy);
      expect(keySceneIndices.every((index, i) => i === 0 || index >= keySceneIndices[i - 1])).toBe(true);
      endings.add(view.currentNode!.text.split(' ').slice(0, 2).join(' '));
    }
    expect(endings).toEqual(new Set(['Den nya', 'Hjärtstenen är', 'Mörkret slår']));
  }, 60_000);
});

// ---------------------------------------------------------------- API behaviour on the dragon demo

describe('mock API behaviour', () => {
  it('allows one playthrough at a time', async () => {
    await api.createPlaythrough(DEMO_ADVENTURE_ID);
    expect(await codeOf(api.createPlaythrough(DEMO_ADVENTURE_ID))).toBe('PLAYTHROUGH_ACTIVE');
  });

  it('replays an idempotent request and rejects a reused key with another payload', async () => {
    const view = await startAdventure(DEMO_ADVENTURE_ID);
    const nodeId = view.currentNode!.id;
    await api.submitDecision(view.id, { nodeId, choiceId: 'ask_fisherman' }, 'same-key');
    const replay = await api.submitDecision(view.id, { nodeId, choiceId: 'ask_fisherman' }, 'same-key');
    expect(replay.lastDecision?.choiceId).toBe('ask_fisherman');
    expect((await api.getStory(view.id)).length).toBe(2);
    expect(await codeOf(api.submitDecision(view.id, { nodeId, choiceId: 'row_out' }, 'same-key'))).toBe('IDEMPOTENCY_CONFLICT');
  });

  it('runs a check, undo, regenerate and a combat', async () => {
    let view = await startAdventure(DEMO_ADVENTURE_ID);
    view = await decide(view.id, { choiceId: 'row_out' });
    expect(view.currentNode!.keySceneId).toBe('lake');

    await api.submitDecision(view.id, { nodeId: view.currentNode!.id, choiceId: 'paddle' }, key());
    view = await settled(view.id);
    expect(view.turnState).toBe('AWAITING_CHECK');
    expect(view.pendingCheck?.instruction).toContain('Den som ror slår för Styrka');

    view = await decide(view.id, { checkResult: 'FAILURE' });
    expect(view.story.npcs.find((npc) => npc.id === 'giant')?.attitude).toBe('HOSTILE');

    // Undo removes the whole decision (choice and roll) and returns to the lake scene.
    await api.undo(view.id, key());
    view = await settled(view.id);
    expect(view).toMatchObject({ turnState: 'AWAITING_DECISION', currentNode: { keySceneId: 'lake' } });
    expect(view.story.npcs.find((npc) => npc.id === 'giant')?.attitude).toBe('WARY');

    await api.submitDecision(view.id, { nodeId: view.currentNode!.id, choiceId: 'paddle' }, key());
    view = await decide(view.id, { checkResult: 'FAILURE' });
    await api.regenerate(view.id, key());
    view = await settled(view.id);
    expect(view.currentNode!.text).toMatch(/^Det blir tyst en stund/);

    view = await decide(view.id, { choiceId: 'fight' });
    expect(view.currentNode!.type).toBe('COMBAT');
    view = await decide(view.id, { combatResult: 'WON' });
    expect(view.currentNode!.text).toContain('Ni får passera');
  });

  it('routes custom text through keyword rules or an improvised scene', async () => {
    let view = await startAdventure(DEMO_ADVENTURE_ID);
    view = await decide(view.id, { customText: 'Vi vill prata med fiskaren' });
    expect(view.story.items).toContain('Holgers brännvin');
    view = await decide(view.id, { customText: 'Vi dansar en jig' });
    expect(view.currentNode!.text).toContain('Vi dansar en jig');
    view = await decide(view.id, { choiceId: 'continue' });
    expect(view.currentNode!.keySceneId).toBe('lake');
  });

  it('a failed AI call can be retried, and abandon ends the playthrough', async () => {
    let view = await startAdventure(DEMO_ADVENTURE_ID);
    saveMockSettings({ aiLatencyMs: 0, aiOnline: true, failNextAiCall: true });
    view = await decide(view.id, { choiceId: 'row_out' });
    expect(view).toMatchObject({ turnState: 'FAILED', failureReason: 'AI_UNAVAILABLE' });
    await api.retry(view.id, key());
    view = await settled(view.id);
    expect(view.currentNode!.keySceneId).toBe('lake');

    await api.abandon(view.id, key());
    expect(await api.getCurrentPlaythrough()).toBeNull();
  });

  it('validates the generator config and completes a generation job', async () => {
    const base: AdventureConfig = { ...DEFAULT_CONFIG, title: 'Test', keySceneCount: 40 };
    expect(await codeOf(api.generateAdventure({ ...base, keySceneCount: 41 }))).toBe('VALIDATION_FAILED');
    expect(await codeOf(api.generateAdventure({ ...base, excludedTags: ['dragons'] }))).toBe('CONFIG_CONFLICT');

    const { jobId } = await api.generateAdventure(base);
    expect((await api.getGenerationJob(jobId)).status).toBe('RUNNING');
    clock += 10_000;
    const job = await api.getGenerationJob(jobId);
    expect(job.status).toBe('COMPLETE');
    expect((await api.getAdventure(job.adventureId!)).title).toBe('Test');
  });

  it('validates adventure patches', async () => {
    expect(await codeOf(api.updateAdventure(DEMO_ADVENTURE_ID, { title: '' }))).toBe('VALIDATION_FAILED');
    expect((await api.updateAdventure(DEMO_ADVENTURE_ID, { title: 'Ny titel' })).title).toBe('Ny titel');
  });
});
