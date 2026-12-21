import { checkInstruction } from './checks';
import {
  currentNode,
  decisionOn,
  liveDecisions,
  liveNodes,
  storyStateOf,
  type DecisionRecord,
  type PlaythroughRecord,
  type StoryNodeRecord,
} from './playthrough';
import type {
  Adventure,
  AdventureSummary,
  DecisionView,
  PartyMember,
  PartyMemberView,
  PlaythroughView,
  StoryEntry,
  StoryNodeView,
} from './types';

// Maps stored records to the DTOs returned by the API. Secrets and AI metadata never leave here.

export function adventureSummary(adventure: Adventure): AdventureSummary {
  return {
    id: adventure.id,
    title: adventure.title,
    hook: adventure.hook,
    keySceneCount: adventure.keyScenes.length,
    playerCount: adventure.config.playerCount,
    createdAt: adventure.createdAt,
  };
}

export function partyView(adventure: Adventure, party: PartyMember[]): PartyMemberView[] {
  return party.map((member) => ({
    ...member,
    archetype:
      adventure.characterOptions.find((option) => option.id === member.characterOptionId)?.archetype ??
      member.customArchetype ??
      '',
  }));
}

export function nodeView(adventure: Adventure, node: StoryNodeRecord): StoryNodeView {
  return {
    id: node.id,
    sequence: node.sequence,
    type: node.type,
    keySceneId: node.keySceneId,
    keySceneName: adventure.keyScenes.find((scene) => scene.id === node.keySceneId)?.name,
    text: node.text,
    boardInstruction: node.boardInstruction,
    choices: node.choices.map(({ id, label, check }) => ({ id, label, check })),
    allowCustom: node.type === 'SCENE',
  };
}

export function decisionView(pt: PlaythroughRecord, decision: DecisionRecord): DecisionView {
  const node = pt.nodes.find((entry) => entry.id === decision.nodeId);
  return {
    id: decision.id,
    nodeId: decision.nodeId,
    choiceId: decision.choiceId,
    choiceLabel: node?.choices.find((choice) => choice.id === decision.choiceId)?.label,
    customText: decision.customText,
    checkResult: decision.checkResult,
    combatResult: decision.combatResult,
  };
}

export function playthroughView(adventure: Adventure, pt: PlaythroughRecord): PlaythroughView {
  const node = currentNode(pt);
  const state = storyStateOf(pt);
  const lastDecision = liveDecisions(pt).at(-1);
  const keySceneIndex = adventure.keyScenes.findIndex((scene) => scene.id === node?.keySceneId);

  let pendingCheck: PlaythroughView['pendingCheck'];
  if (pt.turnState === 'AWAITING_CHECK' && node) {
    const choiceId = decisionOn(pt, node.id)?.choiceId;
    const check = node.choices.find((choice) => choice.id === choiceId)?.check;
    if (check) {
      pendingCheck = { ...check, instruction: checkInstruction(check.who, check.ability, check.difficulty, adventure.config.ruleNotes) };
    }
  }

  return {
    id: pt.id,
    adventureId: pt.adventureId,
    adventureTitle: adventure.title,
    status: pt.status,
    turnState: pt.turnState,
    currentNode: node ? nodeView(adventure, node) : undefined,
    lastDecision: lastDecision ? decisionView(pt, lastDecision) : undefined,
    pendingCheck,
    party: partyView(adventure, pt.party),
    keyScene:
      keySceneIndex >= 0
        ? { name: adventure.keyScenes[keySceneIndex].name, index: keySceneIndex + 1, total: adventure.keyScenes.length }
        : undefined,
    story: {
      clues: state.clues,
      items: state.items,
      npcs: Object.entries(state.npcAttitudes).map(([id, attitude]) => ({
        id,
        name: adventure.npcs.find((npc) => npc.id === id)?.name ?? id,
        attitude,
      })),
    },
    failureReason: pt.failureReason,
    generatingSince: pt.turnState === 'GENERATING' ? pt.pending?.requestedAt : undefined,
    canUndo: pt.turnState !== 'GENERATING' && pt.status !== 'ABANDONED' && liveDecisions(pt).length > 0,
    canRegenerate: pt.status === 'ACTIVE' && pt.turnState === 'AWAITING_DECISION' && node !== undefined && !decisionOn(pt, node.id),
  };
}

export function storyEntries(adventure: Adventure, pt: PlaythroughRecord): StoryEntry[] {
  return liveNodes(pt).map((node) => {
    const decision = decisionOn(pt, node.id);
    return { node: nodeView(adventure, node), decision: decision ? decisionView(pt, decision) : undefined };
  });
}
