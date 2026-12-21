import {
  currentNode,
  storyStateOf,
  type GenerationRequest,
  type NewStoryNode,
  type PlaythroughRecord,
} from '@/core/playthrough';
import { partyView } from '@/core/views';
import type { Adventure } from '@/core/types';
import {
  IMPROVISED_TEMPLATE_ID,
  INTRO_TEMPLATE_ID,
  REGENERATION_OPENINGS,
  SCENE_TEMPLATES,
  type CustomRule,
  type SceneTemplate,
} from './dragonScenes';
import { OATH_ADVENTURE_ID } from './oathAdventure';
import { OATH_INTRO_TEMPLATE_ID, OATH_SCENE_TEMPLATES } from './oathScenes';

// Scripted stand-in for the Game Master AI, shared by the in-browser mock API and the server's
// FakeAiAdapter. It answers a GenerationRequest like an AI adapter: from the adventure, the
// playthrough so far and the decision that triggered the request. The scripted routing for the
// next step is stored in the node's opaque `aiMeta`.

/** All scripted scenes. Template ids are unique across adventures ("ed" prefix for Drakens sista ed). */
const TEMPLATES = { ...SCENE_TEMPLATES, ...OATH_SCENE_TEMPLATES };

/** Intro template per seeded adventure; generated adventures use the dragon demo graph. */
const INTRO_BY_ADVENTURE: Record<string, string> = { [OATH_ADVENTURE_ID]: OATH_INTRO_TEMPLATE_ID };

interface ChoiceRoute {
  next?: string;
  onSuccess?: string;
  onFailure?: string;
}

export interface ScriptMeta {
  templateId: string;
  routes: Record<string, ChoiceRoute>;
  combatOutcomes?: SceneTemplate['combatOutcomes'];
  customRules?: CustomRule[];
  customNext?: string;
}

interface ResolvedTemplate {
  templateId: string;
  customText?: string;
  returnTo?: string;
}

const asMeta = (value: unknown): ScriptMeta | undefined =>
  value && typeof value === 'object' && 'templateId' in value ? (value as ScriptMeta) : undefined;

/** Picks the scripted template that answers `request`. */
function resolveTemplate(adventure: Adventure, pt: PlaythroughRecord, request: GenerationRequest): ResolvedTemplate {
  const intro = { templateId: INTRO_BY_ADVENTURE[adventure.id] ?? INTRO_TEMPLATE_ID };
  if (!request.parentDecisionId) return intro;

  const decision = pt.decisions.find((entry) => entry.id === request.parentDecisionId);
  const node = decision && pt.nodes.find((entry) => entry.id === decision.nodeId);
  const meta = asMeta(node?.aiMeta);
  if (!decision || !meta) return { templateId: IMPROVISED_TEMPLATE_ID };

  if (decision.combatResult) {
    return { templateId: meta.combatOutcomes?.[decision.combatResult] ?? IMPROVISED_TEMPLATE_ID };
  }
  if (decision.customText !== undefined) {
    const text = decision.customText;
    const rule = meta.customRules?.find((entry) => new RegExp(entry.pattern, 'i').test(text));
    if (rule) return { templateId: rule.next };
    const fallback = meta.customNext ?? Object.values(meta.routes).find((route) => route.next)?.next;
    return { templateId: IMPROVISED_TEMPLATE_ID, customText: text, returnTo: fallback };
  }
  const route = decision.choiceId ? meta.routes[decision.choiceId] : undefined;
  if (decision.checkResult) {
    return { templateId: (decision.checkResult === 'SUCCESS' ? route?.onSuccess : route?.onFailure) ?? IMPROVISED_TEMPLATE_ID };
  }
  return { templateId: route?.next ?? IMPROVISED_TEMPLATE_ID };
}

/** Produces the next node for `request`, like an AI adapter would. */
export function scriptedScene(adventure: Adventure, pt: PlaythroughRecord, request: GenerationRequest): NewStoryNode {
  const resolved = resolveTemplate(adventure, pt, request);
  const template = TEMPLATES[resolved.templateId] ?? TEMPLATES[IMPROVISED_TEMPLATE_ID];
  const scene = template({
    adventure,
    state: storyStateOf(pt),
    party: partyView(adventure, pt.party),
    customText: resolved.customText,
    returnTo: resolved.returnTo,
    currentKeySceneId: currentNode(pt)?.keySceneId,
  });
  const opening = REGENERATION_OPENINGS[request.variant % REGENERATION_OPENINGS.length];
  const meta: ScriptMeta = {
    templateId: resolved.templateId,
    routes: Object.fromEntries(
      scene.choices.map(({ id, next, onSuccess, onFailure }) => [id, { next, onSuccess, onFailure }]),
    ),
    combatOutcomes: scene.combatOutcomes,
    customRules: scene.customRules,
    customNext: scene.customNext,
  };

  return {
    type: scene.type,
    keySceneId: scene.keySceneId,
    text: opening + scene.text,
    boardInstruction: scene.boardInstruction,
    choices: scene.choices.map(({ id, label, check }) => (check ? { id, label, check } : { id, label })),
    storyChanges: scene.storyChanges,
    aiMeta: meta,
  };
}
