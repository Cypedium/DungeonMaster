import type { Adventure, Check, CombatResult, EndingKind, NodeType, PartyMemberView } from '../services/types';
import type { StoryChange, StoryState } from '@/core/storyState';

// Scripted scene graph standing in for the live Game Master AI.
// Each template is a function of the current narrative context, so earlier decisions
// (flags, clues, items) change later scenes the same way the real AI is meant to.

export interface ChoiceTemplate {
  id: string;
  label: string;
  check?: Check;
  /** Next template when the choice has no check. */
  next?: string;
  onSuccess?: string;
  onFailure?: string;
}

export interface CustomRule {
  /** Case-insensitive regex source matched against the group's custom choice. */
  pattern: string;
  next: string;
}

export interface SceneTemplate {
  type: NodeType;
  keySceneId: string;
  text: string;
  boardInstruction?: string;
  choices: ChoiceTemplate[];
  combatOutcomes?: Record<CombatResult, string>;
  customRules?: CustomRule[];
  /** Where an unmatched custom choice leads after the improvised scene. */
  customNext?: string;
  storyChanges: StoryChange[];
}

export interface SceneContext {
  adventure: Adventure;
  state: StoryState;
  party: PartyMemberView[];
  customText?: string;
  returnTo?: string;
  currentKeySceneId?: string;
}

export type TemplateFn = (ctx: SceneContext) => SceneTemplate;

export const INTRO_TEMPLATE_ID = 'intro';
export const IMPROVISED_TEMPLATE_ID = 'improvised';

const CLUE_SCAR = 'Draken har ett gammalt ärr under vänstra vingen – en svag punkt.';
const CLUE_ROCKSLIDE = 'Det går stenras vid tredje kurvan i bergspasset.';
const CLUE_TUNNEL = 'En hemlig gång leder genom gruvan rakt in i draknästet.';
const CLUE_EGG = 'Kungen stal drakens ägg för länge sedan.';
const ITEM_SPIRITS = 'Holgers brännvin';

const GIFT_PATTERN = '(mat|matsäck|brännvin|gåva|present|dricka|bjud)';
const TALK_PATTERN = '(prata|tala|förhandla|fråga|ägg)';

export const npcName = (ctx: SceneContext, id: string): string =>
  ctx.adventure.npcs.find((npc) => npc.id === id)?.name ?? id;

export const place = (ctx: SceneContext, keySceneId: string): string =>
  ctx.adventure.keyScenes.find((scene) => scene.id === keySceneId)?.boardLocation ?? keySceneId;

export const hasFlag = (ctx: SceneContext, flag: string): boolean => ctx.state.flags.includes(flag);
export const hasItem = (ctx: SceneContext, item: string): boolean => ctx.state.items.includes(item);
export const knows = (ctx: SceneContext, clue: string): boolean => ctx.state.clues.includes(clue);

export function joinSwedish(names: string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} och ${names[names.length - 1]}`;
}

export function partyNames(ctx: SceneContext): string {
  return joinSwedish(ctx.party.map((member) => member.characterName || member.playerName));
}

export function endingText(ctx: SceneContext, kind: EndingKind): string {
  return ctx.adventure.endings.find((ending) => ending.kind === kind)?.text ?? '';
}

export const enterKeyScene = (keySceneId: string): StoryChange[] => [
  { op: 'ADD_VISITED', keySceneId },
  { op: 'ADVANCE_KEY_SCENE', keySceneId },
];

function lakeConfrontation(ctx: SceneContext, opening: string): SceneTemplate {
  const choices: ChoiceTemplate[] = [
    { id: 'fight', label: 'Slåss mot jätten', next: 'lake_combat' },
    {
      id: 'apologize',
      label: 'Be om ursäkt och försök blidka jätten',
      check: { who: 'Den som är bäst på att prata', ability: 'Övertalning', difficulty: 'NORMAL' },
      onSuccess: 'lake_friend',
      onFailure: 'lake_combat',
    },
  ];
  if (hasItem(ctx, ITEM_SPIRITS)) {
    choices.push({ id: 'gift', label: `Erbjud jätten ${ITEM_SPIRITS}`, next: 'lake_gift' });
  }
  return {
    type: 'SCENE',
    keySceneId: 'lake',
    text: opening,
    choices,
    customRules: [{ pattern: GIFT_PATTERN, next: 'lake_gift' }],
    customNext: 'lake_combat',
    storyChanges: [{ op: 'SET_NPC_ATTITUDE', npcId: 'giant', attitude: 'HOSTILE' }],
  };
}

function friendlyGiant(opening: string, extra: StoryChange[] = []): SceneTemplate {
  return {
    type: 'SCENE',
    keySceneId: 'lake',
    text: `${opening} ”Ro till bergets fot, vänner – men akta er för stenraset vid tredje kurvan i passet.”`,
    choices: [{ id: 'row_on', label: 'Ro vidare mot bergets fot', next: 'pass_arrive' }],
    customNext: 'pass_arrive',
    storyChanges: [
      { op: 'SET_NPC_ATTITUDE', npcId: 'giant', attitude: 'FRIENDLY' },
      { op: 'ADD_FLAG', key: 'giant_friendly' },
      { op: 'ADD_CLUE', text: CLUE_ROCKSLIDE },
      ...extra,
    ],
  };
}

function dragonCombat(ctx: SceneContext, opening: string): SceneTemplate {
  const scar = knows(ctx, CLUE_SCAR) ? ' Ni vet att den är sårbar under vänstra vingen.' : '';
  const pip = ctx.state.npcAttitudes.pip === 'ALLIED' ? ` ${npcName(ctx, 'pip')} gömmer sig bakom en guldhög och hejar på er.` : '';
  return {
    type: 'COMBAT',
    keySceneId: 'nest',
    text: `${opening}\n\nSpela striden på brädet. ${npcName(ctx, 'dragon')} är mycket farlig: svår att träffa, och elden når alla som står samlade.${scar}${pip}`,
    boardInstruction: `Ställ drakens pjäs mitt i ${place(ctx, 'nest')}.`,
    choices: [],
    combatOutcomes: { WON: 'ending_victory', FLED: 'nest_fled', LOST: 'ending_defeat' },
    storyChanges: [{ op: 'SET_NPC_ATTITUDE', npcId: 'dragon', attitude: 'HOSTILE' }],
  };
}

export const SCENE_TEMPLATES: Record<string, TemplateFn> = {
  intro: (ctx) => ({
    type: 'SCENE',
    keySceneId: 'valley',
    text: `${ctx.adventure.hook}\n\n${partyNames(ctx)} – kungens utvalda – samlas vid bryggan.\n\n${ctx.adventure.introText}\n\nPå bryggan står ${npcName(ctx, 'holger')} och vinkar åt er.`,
    boardInstruction: `Ställ era pjäser i båten vid ${place(ctx, 'valley')}.`,
    choices: [
      { id: 'row_out', label: 'Ro ut på sjön direkt', next: 'lake_giant' },
      { id: 'ask_fisherman', label: `Prata med ${npcName(ctx, 'holger')} innan ni ger er av`, next: 'valley_fisherman' },
    ],
    customRules: [{ pattern: TALK_PATTERN, next: 'valley_fisherman' }],
    customNext: 'lake_giant',
    storyChanges: enterKeyScene('valley'),
  }),

  valley_fisherman: (ctx) => ({
    type: 'SCENE',
    keySceneId: 'valley',
    text: `${npcName(ctx, 'holger')} spottar i vattnet och kisar mot bergen. ”Draken? Den har ett gammalt ärr under vänstra vingen. Min farfar gav den det med en harpun.”\n\nHolger trycker en dammig flaska i era händer. ”Farfars brännvin. Jättar är svaga för sånt.”`,
    choices: [{ id: 'row_out', label: 'Tacka och ro ut på sjön', next: 'lake_giant' }],
    customNext: 'lake_giant',
    storyChanges: [
      { op: 'SET_NPC_ATTITUDE', npcId: 'holger', attitude: 'FRIENDLY' },
      { op: 'ADD_CLUE', text: CLUE_SCAR },
      { op: 'ADD_ITEM', name: ITEM_SPIRITS },
    ],
  }),

  lake_giant: (ctx) => {
    const choices: ChoiceTemplate[] = [
      { id: 'talk', label: 'Prata med jätten', next: 'lake_talk' },
      {
        id: 'paddle',
        label: 'Paddla förbi',
        check: { who: 'Den som ror', ability: 'Styrka', difficulty: 'NORMAL' },
        onSuccess: 'lake_paddle_success',
        onFailure: 'lake_paddle_fail',
      },
    ];
    if (hasItem(ctx, ITEM_SPIRITS)) {
      choices.push({ id: 'gift', label: `Erbjud jätten ${ITEM_SPIRITS}`, next: 'lake_gift' });
    }
    return {
      type: 'SCENE',
      keySceneId: 'lake',
      text: `Väl ute på sjön sitter en jätte på en sten. Det är ${npcName(ctx, 'giant')}, och vattnet når jätten bara till knäna.\n\nVill ni prata med jätten eller paddla förbi den?`,
      boardInstruction: `Flytta båten till ${place(ctx, 'lake')}.`,
      choices,
      customRules: [{ pattern: GIFT_PATTERN, next: 'lake_gift' }],
      customNext: 'lake_talk',
      storyChanges: [...enterKeyScene('lake'), { op: 'SET_NPC_ATTITUDE', npcId: 'giant', attitude: 'WARY' }],
    };
  },

  lake_talk: (ctx) => ({
    type: 'SCENE',
    keySceneId: 'lake',
    text: `${npcName(ctx, 'giant')} kliar sig i det mossiga skägget. ”Ingen passerar min sjö utan att svara på en gåta: Vad har tänder men biter aldrig?”`,
    choices: [
      {
        id: 'solve',
        label: 'Försök lösa gåtan',
        check: { who: 'Den klokaste i sällskapet', ability: 'Visdom', difficulty: 'NORMAL' },
        onSuccess: 'lake_friend',
        onFailure: 'lake_angry',
      },
      {
        id: 'paddle_anyway',
        label: 'Strunta i gåtan och paddla förbi',
        check: { who: 'Den som ror', ability: 'Styrka', difficulty: 'HARD' },
        onSuccess: 'lake_paddle_success',
        onFailure: 'lake_angry',
      },
    ],
    customRules: [
      { pattern: 'kam', next: 'lake_friend' },
      { pattern: GIFT_PATTERN, next: 'lake_gift' },
    ],
    customNext: 'lake_angry',
    storyChanges: [],
  }),

  lake_gift: (ctx) =>
    friendlyGiant(
      `${npcName(ctx, 'giant')} smakar, hostar och ler sedan så brett att stenen gungar. ”Det här var gott!”`,
      hasItem(ctx, ITEM_SPIRITS) ? [{ op: 'REMOVE_ITEM', name: ITEM_SPIRITS }] : [],
    ),

  lake_friend: (ctx) =>
    friendlyGiant(`”Rätt!” dundrar ${npcName(ctx, 'giant')} och klappar i händerna så att vågorna skvalpar. ”Det var länge sedan någon pratade med mig.”`),

  lake_paddle_success: (ctx) => ({
    type: 'SCENE',
    keySceneId: 'lake',
    text: `Ni ror så att årorna böjer sig. ${npcName(ctx, 'giant')} hinner bara grymta innan ni glider förbi och försvinner bakom en udde.`,
    choices: [{ id: 'land', label: 'Gå i land vid bergets fot', next: 'pass_arrive' }],
    customNext: 'pass_arrive',
    storyChanges: [{ op: 'ADD_FLAG', key: 'passed_giant' }],
  }),

  lake_paddle_fail: (ctx) =>
    lakeConfrontation(
      ctx,
      `Båten går i sakta mak, och ${npcName(ctx, 'giant')} sträcker ut en hand stor som en roddbåt. ”Vart ska ni så bråttom?” mullrar jätten.`,
    ),

  lake_angry: (ctx) =>
    lakeConfrontation(
      ctx,
      `${npcName(ctx, 'giant')} rynkar ögonbrynen så att det knakar. ”Fel! Och oförskämt!” Jätten reser sig långsamt ur vattnet.`,
    ),

  lake_combat: (ctx) => ({
    type: 'COMBAT',
    keySceneId: 'lake',
    text: `${npcName(ctx, 'giant')} reser sig ur sjön, droppande och arg.\n\nSpela striden på brädet. Jätten är mycket stark men långsam. Den som tar sig bakom jätten är svår för den att träffa – men den som står kvar i båten är ett lätt mål.`,
    boardInstruction: 'Ställ jättens pjäs bredvid båten.',
    choices: [],
    combatOutcomes: { WON: 'lake_won', FLED: 'lake_thrown', LOST: 'lake_thrown' },
    storyChanges: [],
  }),

  lake_won: (ctx) => ({
    type: 'SCENE',
    keySceneId: 'lake',
    text: `${npcName(ctx, 'giant')} plaskar baklänges ned i sjön med ett vrål som skrämmer upp alla fåglar i dalen. ”Okej, okej! Ni får passera!”`,
    choices: [{ id: 'row_on', label: 'Ro vidare mot bergets fot', next: 'pass_arrive' }],
    customNext: 'pass_arrive',
    storyChanges: [
      { op: 'ADD_FLAG', key: 'giant_defeated' },
      { op: 'SET_NPC_ATTITUDE', npcId: 'giant', attitude: 'WARY' },
    ],
  }),

  lake_thrown: (ctx) => ({
    type: 'SCENE',
    keySceneId: 'lake',
    text: `${npcName(ctx, 'giant')} lyfter båten – med er i – och slungar den mot stranden. Ni landar blöta och omtumlade vid bergets fot.`,
    boardInstruction: 'Varje rollperson tar skada som vid ett fall, enligt era regler.',
    choices: [{ id: 'crawl', label: 'Kravla upp på land', next: 'pass_arrive' }],
    customNext: 'pass_arrive',
    storyChanges: [{ op: 'ADD_FLAG', key: 'soaked' }],
  }),

  pass_arrive: (ctx) => {
    const warned = knows(ctx, CLUE_ROCKSLIDE);
    const soaked = hasFlag(ctx, 'soaked') ? ' Era kläder är fortfarande blöta och kalla.' : '';
    const memory = warned ? ' Ni minns jättens varning om tredje kurvan.' : '';
    const choices: ChoiceTemplate[] = [
      { id: 'road', label: 'Följ den breda vägen genom passet', next: warned ? 'pass_avoid' : 'pass_rockslide' },
      {
        id: 'ledge',
        label: 'Ta den smala hyllan längs stupet',
        check: { who: 'Den som går först', ability: 'Smidighet', difficulty: 'HARD' },
        onSuccess: 'pass_ok',
        onFailure: 'pass_hurt',
      },
    ];
    if (warned) choices.push({ id: 'climb', label: 'Klättra förbi tredje kurvan högre upp', next: 'pass_avoid' });
    return {
      type: 'SCENE',
      keySceneId: 'pass',
      text: `Bergspasset slingrar sig uppåt mellan branta klippor. Vinden viner, och långt ovanför syns rök från bergstoppen.${soaked}${memory}`,
      boardInstruction: `Flytta era pjäser till ${place(ctx, 'pass')}.`,
      choices,
      customNext: 'pass_rockslide',
      storyChanges: enterKeyScene('pass'),
    };
  },

  pass_rockslide: () => ({
    type: 'SCENE',
    keySceneId: 'pass',
    text: 'Vid tredje kurvan mullrar det ovanför er. Stenras! Block stora som tunnor studsar nedför berget.',
    choices: [
      {
        id: 'dodge',
        label: 'Kasta er undan',
        check: { who: 'Alla', ability: 'Smidighet', difficulty: 'NORMAL' },
        onSuccess: 'pass_ok',
        onFailure: 'pass_hurt',
      },
    ],
    customNext: 'pass_hurt',
    storyChanges: [],
  }),

  pass_avoid: () => ({
    type: 'SCENE',
    keySceneId: 'pass',
    text: 'Ni tar en omväg högre upp och ser stenarna rasa ned på vägen där ni annars hade gått. Jätten hade rätt.',
    choices: [{ id: 'climb_on', label: 'Fortsätt uppåt', next: 'mine_arrive' }],
    customNext: 'mine_arrive',
    storyChanges: [{ op: 'ADD_FLAG', key: 'avoided_rockslide' }],
  }),

  pass_ok: () => ({
    type: 'SCENE',
    keySceneId: 'pass',
    text: 'Ni tar er igenom passet utan en skråma. Luften blir tunnare, och röklukten starkare.',
    choices: [{ id: 'climb_on', label: 'Fortsätt uppåt', next: 'mine_arrive' }],
    customNext: 'mine_arrive',
    storyChanges: [],
  }),

  pass_hurt: () => ({
    type: 'SCENE',
    keySceneId: 'pass',
    text: 'Ni kommer igenom, men skrapade och mörbultade.',
    boardInstruction: 'De som misslyckades tar lätt skada enligt era regler.',
    choices: [{ id: 'climb_on', label: 'Bita ihop och fortsätta uppåt', next: 'mine_arrive' }],
    customNext: 'mine_arrive',
    storyChanges: [{ op: 'ADD_FLAG', key: 'bruised' }],
  }),

  mine_arrive: (ctx) => ({
    type: 'SCENE',
    keySceneId: 'mine',
    text: `Vid passets topp gapar ingången till en övergiven dvärggruva. På en sten utanför sitter en liten kobold, ${npcName(ctx, 'pip')}, och snyftar.`,
    boardInstruction: `Flytta era pjäser till ${place(ctx, 'mine')}.`,
    choices: [
      { id: 'help', label: 'Fråga vad som hänt', next: 'mine_help' },
      { id: 'ignore', label: 'Gå förbi mot draknästet', next: 'nest_arrive' },
      { id: 'scare', label: 'Skräm iväg koboldet', next: 'mine_scare' },
    ],
    customRules: [{ pattern: '(hjälp|tröst|fråga|prata)', next: 'mine_help' }],
    customNext: 'nest_arrive',
    storyChanges: [...enterKeyScene('mine'), { op: 'SET_NPC_ATTITUDE', npcId: 'pip', attitude: 'NEUTRAL' }],
  }),

  mine_help: (ctx) => ({
    type: 'SCENE',
    keySceneId: 'mine',
    text: `”Draken åt min ponny”, snörvlar ${npcName(ctx, 'pip')}. ”Men jag vet en hemlig gång genom gruvan som leder rakt in i nästet. Ta mig med, så visar jag!”`,
    choices: [{ id: 'follow', label: 'Följ med genom den hemliga gången', next: 'nest_arrive' }],
    customNext: 'nest_arrive',
    storyChanges: [
      { op: 'SET_NPC_ATTITUDE', npcId: 'pip', attitude: 'ALLIED' },
      { op: 'ADD_FLAG', key: 'secret_tunnel' },
      { op: 'ADD_CLUE', text: CLUE_TUNNEL },
    ],
  }),

  mine_scare: (ctx) => ({
    type: 'SCENE',
    keySceneId: 'mine',
    text: `${npcName(ctx, 'pip')} piper till och försvinner in i mörkret. Bakom er hör ni något skrapa i gruvgångarna …`,
    choices: [{ id: 'go_on', label: 'Skynda vidare mot draknästet', next: 'nest_arrive' }],
    customNext: 'nest_arrive',
    storyChanges: [{ op: 'SET_NPC_ATTITUDE', npcId: 'pip', attitude: 'HOSTILE' }],
  }),

  nest_arrive: (ctx) => {
    const tunnel = hasFlag(ctx, 'secret_tunnel');
    const choices: ChoiceTemplate[] = [];
    if (tunnel) {
      choices.push({
        id: 'tunnel',
        label: 'Smyg fram genom den hemliga gången',
        check: { who: 'Alla', ability: 'Smidighet', difficulty: 'EASY' },
        onSuccess: 'nest_ambush',
        onFailure: 'nest_combat',
      });
    } else {
      choices.push({
        id: 'sneak',
        label: 'Smyg fram och anfall medan den sover',
        check: { who: 'Alla', ability: 'Smidighet', difficulty: 'HARD' },
        onSuccess: 'nest_ambush',
        onFailure: 'nest_combat',
      });
    }
    choices.push(
      { id: 'challenge', label: 'Väck draken och utmana den', next: 'nest_combat' },
      { id: 'talk', label: 'Försök tala med draken', next: 'nest_talk' },
    );
    const tunnelText = tunnel ? ` ${npcName(ctx, 'pip')}s hemliga gång mynnar bakom en hög med guldmynt, bara några steg från draken.` : '';
    return {
      type: 'SCENE',
      keySceneId: 'nest',
      text: `Draknästet ligger i en krater av svart sten. Ben och guld ligger överallt, och i mitten sover ${npcName(ctx, 'dragon')}. Varje andetag får det att glöda mellan tänderna.${tunnelText}`,
      boardInstruction: `Flytta era pjäser till ${place(ctx, 'nest')}.`,
      choices,
      customRules: [{ pattern: TALK_PATTERN, next: 'nest_talk' }],
      customNext: 'nest_combat',
      storyChanges: enterKeyScene('nest'),
    };
  },

  nest_ambush: (ctx) => dragonCombat(ctx, 'Ni är över draken innan den hunnit öppna ögonen! Ni får första anfallet, och draken börjar striden omtöcknad.'),

  nest_combat: (ctx) => dragonCombat(ctx, 'Draken slår upp ögonen och reser sig i ett moln av svavel!'),

  nest_talk: (ctx) => ({
    type: 'SCENE',
    keySceneId: 'nest',
    text: `${npcName(ctx, 'dragon')} öppnar ett gult öga. ”Kungen … Kungen stal mitt ägg för hundra år sedan. Därför bränner jag hans land.”`,
    choices: [
      { id: 'promise', label: 'Lova att återlämna ägget', next: 'ending_compromise' },
      { id: 'attack', label: 'Anfall medan den pratar', next: 'nest_combat' },
    ],
    customRules: [{ pattern: '(lova|ägg|återlämna|ge tillbaka)', next: 'ending_compromise' }],
    customNext: 'nest_combat',
    storyChanges: [
      { op: 'ADD_CLUE', text: CLUE_EGG },
      { op: 'SET_NPC_ATTITUDE', npcId: 'dragon', attitude: 'WARY' },
    ],
  }),

  nest_fled: (ctx) => ({
    type: 'SCENE',
    keySceneId: 'nest',
    text: `Ni flyr ut ur nästet och gömmer er bland klipporna. ${npcName(ctx, 'dragon')} cirklar ovanför och sprutar eld över stenarna.`,
    choices: [
      { id: 'again', label: 'Samla mod och anfall igen', next: 'nest_combat' },
      { id: 'talk', label: 'Ropa till draken att ni vill prata', next: 'nest_talk' },
      { id: 'give_up', label: 'Ge upp och vänd hem', next: 'ending_defeat' },
    ],
    customNext: 'nest_combat',
    storyChanges: [{ op: 'ADD_FLAG', key: 'fled_dragon' }],
  }),

  ending_victory: (ctx) => ({
    type: 'ENDING',
    keySceneId: 'nest',
    text: `${endingText(ctx, 'VICTORY')}${hasFlag(ctx, 'giant_friendly') ? `\n\nNär ni ror hem vinkar ${npcName(ctx, 'giant')} och bjuder på en klunk ur sin egen flaska.` : ''}`,
    choices: [],
    storyChanges: [],
  }),

  ending_compromise: (ctx) => ({
    type: 'ENDING',
    keySceneId: 'nest',
    text: endingText(ctx, 'COMPROMISE'),
    choices: [],
    storyChanges: [{ op: 'SET_NPC_ATTITUDE', npcId: 'dragon', attitude: 'NEUTRAL' }],
  }),

  ending_defeat: (ctx) => ({
    type: 'ENDING',
    keySceneId: 'nest',
    text: endingText(ctx, 'DEFEAT'),
    choices: [],
    storyChanges: [],
  }),

  improvised: (ctx) => ({
    type: 'SCENE',
    keySceneId: ctx.currentKeySceneId ?? 'valley',
    text: `Ni bestämmer er: ”${ctx.customText ?? ''}”.\n\nSpelledaren funderar ett ögonblick och nickar. Det går inte riktigt som ni tänkt, men inte illa heller – världen anpassar sig efter ert infall.\n\n(Mockläge: en riktig AI-spelledare skulle bemöta just ert val i detalj.)`,
    choices: [{ id: 'continue', label: 'Fortsätt äventyret', next: ctx.returnTo ?? 'lake_giant' }],
    customNext: ctx.returnTo,
    storyChanges: [],
  }),
};

/** Openings prepended when a scene is regenerated, so the new version visibly differs. */
export const REGENERATION_OPENINGS = [
  '',
  'Det blir tyst en stund innan något händer. ',
  'En kall vind sveper förbi. ',
  'Någonstans långt borta kraxar en korp. ',
];
