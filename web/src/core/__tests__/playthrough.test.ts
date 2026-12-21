import {
  abandon,
  completeGeneration,
  createPlaythrough,
  currentNode,
  failGeneration,
  liveNodes,
  regenerate,
  retry,
  setParty,
  startPlaythrough,
  storyStateOf,
  submitDecision,
  undo,
  type NewStoryNode,
} from '../playthrough';
import { playthroughView, storyEntries, adventureSummary } from '../views';
import { adventure, testContext } from './fixtures';

const adv = adventure();
const party = [
  { seat: 5, playerName: 'Lisa', characterOptionId: 'knight', characterName: 'Ebba' },
  { seat: 9, playerName: 'Kim', customArchetype: 'Bard', characterName: '' },
];

const scene = (overrides: Partial<NewStoryNode> = {}): NewStoryNode => ({
  type: 'SCENE',
  keySceneId: 'ks1',
  text: 'Vill ni prata med jätten eller paddla förbi den?',
  choices: [
    { id: 'talk', label: 'Prata' },
    { id: 'paddle', label: 'Paddla förbi', check: { who: 'Den som ror', ability: 'Styrka', difficulty: 'NORMAL' } },
  ],
  storyChanges: [{ op: 'SET_NPC_ATTITUDE', npcId: 'giant', attitude: 'WARY' }],
  ...overrides,
});

const expectCode = (action: () => unknown, code: string) => expect(action).toThrow(expect.objectContaining({ code }));

/** A started playthrough whose opening scene has been generated. */
function started() {
  const ctx = testContext();
  let pt = createPlaythrough(ctx, adv.id, []);
  pt = setParty(ctx, pt, adv, party);
  pt = startPlaythrough(ctx, pt);
  pt = completeGeneration(ctx, pt, pt.pending!.id, scene());
  return { ctx, pt };
}

describe('setup', () => {
  it('allows only one playthrough in progress', () => {
    const ctx = testContext();
    const first = createPlaythrough(ctx, adv.id, []);
    expectCode(() => createPlaythrough(ctx, adv.id, [first]), 'PLAYTHROUGH_ACTIVE');
    expect(() => createPlaythrough(ctx, adv.id, [{ ...first, status: 'FINISHED' }])).not.toThrow();
  });

  it('renumbers seats and validates character options', () => {
    const ctx = testContext();
    const pt = setParty(ctx, createPlaythrough(ctx, adv.id, []), adv, party);
    expect(pt.party.map((member) => member.seat)).toEqual([1, 2]);
    expectCode(() => setParty(ctx, pt, adv, [{ seat: 1, playerName: 'X', characterOptionId: 'wizard', characterName: '' }]), 'VALIDATION_FAILED');
    expectCode(() => setParty(ctx, pt, adv, []), 'VALIDATION_FAILED');
    expectCode(() => setParty(ctx, pt, adv, [{ seat: 1, playerName: ' ', customArchetype: 'Bard', characterName: '' }]), 'VALIDATION_FAILED');
  });

  it('needs a party to start and starts only once', () => {
    const ctx = testContext();
    const empty = createPlaythrough(ctx, adv.id, []);
    expectCode(() => startPlaythrough(ctx, empty), 'VALIDATION_FAILED');
    const running = startPlaythrough(ctx, setParty(ctx, empty, adv, party));
    expect(running).toMatchObject({ status: 'ACTIVE', turnState: 'GENERATING' });
    expectCode(() => startPlaythrough(ctx, running), 'INVALID_TURN_STATE');
    expectCode(() => setParty(ctx, running, adv, party), 'INVALID_TURN_STATE');
  });

  it('never mutates the input record', () => {
    const ctx = testContext();
    const pt = setParty(ctx, createPlaythrough(ctx, adv.id, []), adv, party);
    const snapshot = structuredClone(pt);
    startPlaythrough(ctx, pt);
    expect(pt).toEqual(snapshot);
  });
});

describe('decisions', () => {
  it('a plain choice requests the next scene', () => {
    const { ctx, pt } = started();
    const next = submitDecision(ctx, pt, { nodeId: currentNode(pt)!.id, choiceId: 'talk' });
    expect(next.turnState).toBe('GENERATING');
    expect(next.pending?.parentDecisionId).toBe(next.decisions[0].id);
  });

  it('a choice with a check waits for the result from the table', () => {
    const { ctx, pt } = started();
    const nodeId = currentNode(pt)!.id;
    const waiting = submitDecision(ctx, pt, { nodeId, choiceId: 'paddle' });
    expect(waiting.turnState).toBe('AWAITING_CHECK');
    expect(playthroughView(adv, waiting).pendingCheck?.instruction).toBe(
      'Den som ror slår för Styrka (Normal). Enligt era regler: T20 under',
    );
    expectCode(() => submitDecision(ctx, waiting, { nodeId, choiceId: 'talk' }), 'VALIDATION_FAILED');
    const rolled = submitDecision(ctx, waiting, { nodeId, checkResult: 'FAILURE' });
    expect(rolled.turnState).toBe('GENERATING');
    expect(rolled.decisions[0].checkResult).toBe('FAILURE');
  });

  it('custom text is trimmed and stored', () => {
    const { ctx, pt } = started();
    const next = submitDecision(ctx, pt, { nodeId: currentNode(pt)!.id, customText: '  Vi sjunger för jätten ' });
    expect(next.decisions[0].customText).toBe('Vi sjunger för jätten');
    expectCode(() => submitDecision(ctx, pt, { nodeId: currentNode(pt)!.id, customText: '   ' }), 'VALIDATION_FAILED');
  });

  it('combat nodes take a combat result', () => {
    const { ctx, pt } = started();
    const decided = submitDecision(ctx, pt, { nodeId: currentNode(pt)!.id, choiceId: 'talk' });
    const combat = completeGeneration(ctx, decided, decided.pending!.id, scene({ type: 'COMBAT', choices: [] }));
    const nodeId = currentNode(combat)!.id;
    expectCode(() => submitDecision(ctx, combat, { nodeId, choiceId: 'talk' }), 'VALIDATION_FAILED');
    expect(submitDecision(ctx, combat, { nodeId, combatResult: 'FLED' }).decisions.at(-1)?.combatResult).toBe('FLED');
  });

  it('rejects stale nodes, unknown choices and decisions while generating', () => {
    const { ctx, pt } = started();
    expectCode(() => submitDecision(ctx, pt, { nodeId: 'old', choiceId: 'talk' }), 'INVALID_TURN_STATE');
    expectCode(() => submitDecision(ctx, pt, { nodeId: currentNode(pt)!.id, choiceId: 'fly' }), 'VALIDATION_FAILED');
    const generating = submitDecision(ctx, pt, { nodeId: currentNode(pt)!.id, choiceId: 'talk' });
    expectCode(() => submitDecision(ctx, generating, { nodeId: currentNode(pt)!.id, choiceId: 'talk' }), 'INVALID_TURN_STATE');
  });

  it('an ending finishes the playthrough and accepts no more decisions', () => {
    const { ctx, pt } = started();
    const decided = submitDecision(ctx, pt, { nodeId: currentNode(pt)!.id, choiceId: 'talk' });
    const ended = completeGeneration(ctx, decided, decided.pending!.id, scene({ type: 'ENDING', choices: [] }));
    expect(ended.status).toBe('FINISHED');
    expectCode(() => submitDecision(ctx, ended, { nodeId: currentNode(ended)!.id, choiceId: 'talk' }), 'INVALID_TURN_STATE');
  });
});

describe('undo, regenerate, retry, abandon', () => {
  it('undo marks the decision and its node as undone and replays the story state', () => {
    const { ctx, pt } = started();
    const decided = submitDecision(ctx, pt, { nodeId: currentNode(pt)!.id, choiceId: 'talk' });
    const friendly = scene({ storyChanges: [{ op: 'SET_NPC_ATTITUDE', npcId: 'giant', attitude: 'FRIENDLY' }] });
    const after = completeGeneration(ctx, decided, decided.pending!.id, friendly);
    expect(storyStateOf(after).npcAttitudes.giant).toBe('FRIENDLY');

    const undone = undo(ctx, after);
    expect(liveNodes(undone)).toHaveLength(1);
    expect(undone.nodes).toHaveLength(2);
    expect(storyStateOf(undone).npcAttitudes.giant).toBe('WARY');
    expect(playthroughView(adv, undone).canUndo).toBe(false);
    expectCode(() => undo(ctx, undone), 'NOTHING_TO_UNDO');
  });

  it('undo is not allowed while generating', () => {
    const { ctx, pt } = started();
    const generating = submitDecision(ctx, pt, { nodeId: currentNode(pt)!.id, choiceId: 'talk' });
    expectCode(() => undo(ctx, generating), 'INVALID_TURN_STATE');
  });

  it('undo after an ending reopens the playthrough', () => {
    const { ctx, pt } = started();
    const decided = submitDecision(ctx, pt, { nodeId: currentNode(pt)!.id, choiceId: 'talk' });
    const ended = completeGeneration(ctx, decided, decided.pending!.id, scene({ type: 'ENDING', choices: [] }));
    expect(undo(ctx, ended).status).toBe('ACTIVE');
  });

  it('regenerate replaces an undecided scene with a new variant', () => {
    const { ctx, pt } = started();
    const regenerating = regenerate(ctx, pt);
    expect(regenerating.pending?.variant).toBe(1);
    const replaced = completeGeneration(ctx, regenerating, regenerating.pending!.id, scene({ text: 'Ny version' }));
    expect(currentNode(replaced)).toMatchObject({ text: 'Ny version', variant: 1, sequence: 2 });
    expect(storyEntries(adv, replaced)).toHaveLength(1);

    const decided = submitDecision(ctx, replaced, { nodeId: currentNode(replaced)!.id, choiceId: 'paddle' });
    expectCode(() => regenerate(ctx, decided), 'INVALID_TURN_STATE');
  });

  it('a failed generation can be retried and stale results are ignored', () => {
    const { ctx, pt } = started();
    const generating = submitDecision(ctx, pt, { nodeId: currentNode(pt)!.id, choiceId: 'talk' });
    const firstRequest = generating.pending!.id;
    const failed = failGeneration(ctx, generating, firstRequest, 'AI_TIMEOUT');
    expect(failed).toMatchObject({ turnState: 'FAILED', failureReason: 'AI_TIMEOUT' });
    expectCode(() => retry(ctx, generating), 'INVALID_TURN_STATE');

    const retried = retry(ctx, failed);
    expect(retried.pending?.id).not.toBe(firstRequest);
    expect(retried.pending?.parentDecisionId).toBe(generating.pending?.parentDecisionId);
    expect(completeGeneration(ctx, retried, firstRequest, scene())).toBe(retried);
    expect(failGeneration(ctx, retried, firstRequest, 'AI_TIMEOUT')).toBe(retried);
    expect(completeGeneration(ctx, retried, retried.pending!.id, scene()).turnState).toBe('AWAITING_DECISION');
  });

  it('abandon ends the playthrough and drops the pending request', () => {
    const { ctx, pt } = started();
    const generating = submitDecision(ctx, pt, { nodeId: currentNode(pt)!.id, choiceId: 'talk' });
    const abandoned = abandon(ctx, generating);
    expect(abandoned).toMatchObject({ status: 'ABANDONED', pending: undefined });
    expect(completeGeneration(ctx, abandoned, generating.pending!.id, scene())).toBe(abandoned);
    expectCode(() => abandon(ctx, abandoned), 'INVALID_TURN_STATE');
    expectCode(() => undo(ctx, abandoned), 'INVALID_TURN_STATE');
  });
});

describe('views', () => {
  it('shows progress, party archetypes and visible story state, but no AI metadata', () => {
    const { pt } = started();
    const view = playthroughView(adv, { ...pt, nodes: pt.nodes.map((node) => ({ ...node, aiMeta: { secret: 1 } })) });
    expect(view.keyScene).toEqual({ name: 'Plats 1', index: 1, total: 3 });
    expect(view.party.map((member) => member.archetype)).toEqual(['Riddaren', 'Bard']);
    expect(view.story.npcs).toEqual([{ id: 'giant', name: 'Jätten', attitude: 'WARY' }]);
    expect(JSON.stringify(view)).not.toContain('secret');
    expect(view.canRegenerate).toBe(true);
    expect(adventureSummary(adv)).toMatchObject({ keySceneCount: 3, playerCount: 2 });
  });
});
