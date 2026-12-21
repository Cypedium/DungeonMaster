import type { CombatResult, Difficulty, NpcAttitude } from '../services/types';
import {
  enterKeyScene,
  endingText,
  hasFlag,
  hasItem,
  knows,
  npcName,
  partyNames,
  place,
  joinSwedish,
  type ChoiceTemplate,
  type CustomRule,
  type SceneContext,
  type SceneTemplate,
  type TemplateFn,
} from './dragonScenes';
import type { StoryChange } from '@/core/storyState';

// Scripted scene graph for "Drakens sista ed", standing in for the live Game Master AI.
// One key scene per chapter of the source story (20 in total). Template ids are prefixed
// with "ed" so they can share one registry with the dragon demo.

export const OATH_INTRO_TEMPLATE_ID = 'ed1';

// ---------------------------------------------------------------- items and clues

const ITEM_FEATHER = 'Svart fjäder med sjutaggad krona';
const ITEM_BOOK = 'Den grå boken';
const ITEM_SHELL = 'Pärlemorskal';
const ITEM_BELL = 'Portklockan';
const ITEM_STARSTONE = 'Brummas stjärnsten';
const ITEM_PEARL = 'Okkaras bleka pärla';
const ITEM_NACRE = 'Okkaras pärlemor';
const ITEM_BLACK_SCALE = 'Svart drakfjäll';
const ITEM_KEY = 'Runas bennyckel';
const ITEM_GOLDEN_SCALE = 'Gyllene drakfjäll';
const ITEM_PLATE = 'Silverplattan';
const ITEM_CONFESSION = 'Alriks skriftliga erkännande';

const CLUE_ASH = 'Askan luktar salmiak och våt sten – inte eld.';
const CLUE_MAPS = 'Någon har ritat om kartorna kring Eldberget.';
const CLUE_CROWN = 'En krona med sju taggar märker vägen till den gamla pakten.';
const CLUE_OATH = 'Drakeden – en pakt mellan kronan, bergets väktare och havets folk – försvann ur arkiven.';
const CLUE_HEARTSTONE = 'Skattjägarna letar efter vägen till hjärtstenen.';
const CLUE_GUARDIAN = 'Draken kallades förr Väktaren vid Eldberget.';
const CLUE_GUARDIANS = 'Tre väktare – eld, sten och djup – höll en gång riket tryggt.';
const CLUE_CHAIN = 'Att döda draken släpper lös elden – någon håller kedjans andra ände.';
const CLUE_CRYSTAL = 'Fyrens blå kristall stals av någon med fina händer, inte av en sjöman.';
const CLUE_RING = 'En man med en ring av sju taggar ligger bakom stölden av fyrens kristall.';
const CLUE_FORGERY = 'Malverin visade kungen förfalskade bevis.';
const CLUE_MEMORY = 'Malverins maskiner äter minnen och skickar kraften mot Eldberget.';
const CLUE_SILVER = 'Askan innehåller silverkorn – maskinerna mal hjärtstenen till damm.';
const CLUE_VOID = 'Väktarna band frivilligt sina krafter för att hålla ett uråldrigt tomrum borta.';
const CLUE_FOURTH = 'Edens fjärde villkor: den som bryter eden ska själv ge upp makten över den.';
const CLUE_COUNCIL = 'Den första eden slöts av alla folk tillsammans – inte av en kung.';

// ---------------------------------------------------------------- helpers

type Ctx = SceneContext;

const attitudeOf = (ctx: Ctx, npcId: string): NpcAttitude | undefined => ctx.state.npcAttitudes[npcId];
const isAlly = (ctx: Ctx, npcId: string): boolean => attitudeOf(ctx, npcId) === 'ALLIED';
const isFriend = (ctx: Ctx, npcId: string): boolean => {
  const attitude = attitudeOf(ctx, npcId);
  return attitude === 'FRIENDLY' || attitude === 'ALLIED';
};
const when = (condition: boolean, text: string): string => (condition ? text : '');
const setNpc = (npcId: string, attitude: NpcAttitude): StoryChange => ({ op: 'SET_NPC_ATTITUDE', npcId, attitude });
const flag = (key: string): StoryChange => ({ op: 'ADD_FLAG', key });
const item = (name: string): StoryChange => ({ op: 'ADD_ITEM', name });
const dropItem = (name: string): StoryChange => ({ op: 'REMOVE_ITEM', name });
const clue = (text: string): StoryChange => ({ op: 'ADD_CLUE', text });

const DAMAGE = 'De som drabbas tar skada enligt era regler.';
const move = (ctx: Ctx, keySceneId: string): string => `Flytta era pjäser till ${place(ctx, keySceneId)}.`;

const go = (id: string, label: string, next: string): ChoiceTemplate => ({ id, label, next });

function check(
  id: string,
  label: string,
  who: string,
  ability: string,
  difficulty: Difficulty,
  onSuccess: string,
  onFailure: string,
): ChoiceTemplate {
  return { id, label, check: { who, ability, difficulty }, onSuccess, onFailure };
}

interface SceneOptions {
  changes?: StoryChange[];
  board?: string;
  rules?: CustomRule[];
  customNext?: string;
}

function scene(keySceneId: string, text: string, choices: ChoiceTemplate[], options: SceneOptions = {}): SceneTemplate {
  return {
    type: 'SCENE',
    keySceneId,
    text,
    boardInstruction: options.board,
    choices,
    customRules: options.rules,
    // Unmatched custom choices continue along the first scripted path.
    customNext: options.customNext ?? choices.map((choice) => choice.next ?? choice.onFailure).find(Boolean),
    storyChanges: options.changes ?? [],
  };
}

function combat(
  keySceneId: string,
  text: string,
  board: string,
  outcomes: Record<CombatResult, string>,
  changes: StoryChange[] = [],
): SceneTemplate {
  return {
    type: 'COMBAT',
    keySceneId,
    text: `${text}\n\nSpela striden på brädet och ange sedan hur den gick.`,
    boardInstruction: board,
    choices: [],
    combatOutcomes: outcomes,
    storyChanges: changes,
  };
}

/** Number of pieces of evidence the group can show the king. */
function evidenceList(ctx: Ctx): string[] {
  const evidence: string[] = [];
  if (hasItem(ctx, ITEM_BOOK)) evidence.push('den grå boken');
  if (hasItem(ctx, ITEM_PLATE)) evidence.push('silverplattan');
  if (hasItem(ctx, ITEM_GOLDEN_SCALE)) evidence.push('det gyllene fjället');
  if (hasItem(ctx, ITEM_CONFESSION)) evidence.push('Alriks erkännande');
  if (knows(ctx, CLUE_FORGERY)) evidence.push('Okkaras bild av förfalskningen');
  return evidence;
}

function allyNames(ctx: Ctx): string[] {
  const excluded = new Set(['edvard', 'malverin', 'varkhyl']);
  return Object.keys(ctx.state.npcAttitudes)
    .filter((npcId) => !excluded.has(npcId) && isFriend(ctx, npcId))
    .map((npcId) => npcName(ctx, npcId));
}

// ---------------------------------------------------------------- shared scene builders

function seraScene(ctx: Ctx, opening: string, extra: StoryChange[] = []): SceneTemplate {
  const jon = hasFlag(ctx, 'jon_rescued') ? ' Jon gömmer sig bakom er tills hon bjuder honom på varmt vatten och bröd.' : '';
  return scene(
    'vagtullen',
    `${opening}\n\nSera medger motvilligt att hon tjänat i kungens livgarde. Hon lämnade det efter att ha sett oskyldiga människor gripas på order av rikskansler Malverin.${jon}\n\nUnder kvällsvakten berättar Alrik att draken inte alltid hetat Varkhyl den Förskräcklige. Förr kallades den Väktaren vid Eldberget.`,
    [go('trust', 'Låt Sera följa med som en av er', 'ed2_trust'), go('wary', 'Låt henne följa med, men håll ett öga på henne', 'ed3')],
    { changes: [setNpc('sera', 'NEUTRAL'), clue(CLUE_GUARDIAN), ...extra], customNext: 'ed3' },
  );
}

const MALVERIN_VOICE =
  '\n\nDå hörs en röst genom ett mässingsrör ur djupet: ”Tack för att ni öppnade låset”, säger rikskansler Malverin. ”Nu är hjärtstenen min.” Golvet skälver, ett rött ljus stiger ur schaktet och portarna slår igen bakom er.';

function dragonQuestion2(ctx: Ctx, opening: string): SceneTemplate {
  const sera = isAlly(ctx, 'sera') ? ' Sera kliver fram och berättar om order hon följt och om människor hon borde ha försvarat.' : '';
  const alrik = isFriend(ctx, 'alrik')
    ? ' Alrik tar av sig mössan: ”Jag borde ha talat tidigare. Jag kan inte göra tiden ogjord, men jag kan säga sanningen offentligt.”'
    : '';
  const easy = isAlly(ctx, 'sera') && isFriend(ctx, 'alrik');
  return scene(
    'drakensal',
    `${opening}\n\n”Vad skyddar ni”, frågar draken, ”om det ni skyddar ber er sluta?”${sera}${alrik}`,
    [
      check('answer', 'Svara draken ärligt', 'Den som svarar för gruppen', 'Visdom', easy ? 'EASY' : 'NORMAL', 'ed10_q3', 'ed10_q3_burn'),
      go('attack', 'Anfall draken medan den är fjättrad', 'ed10_combat'),
    ],
    { customNext: 'ed10_q3' },
  );
}

function dragonQuestion3(ctx: Ctx, opening: string): SceneTemplate {
  const glow = hasItem(ctx, ITEM_NACRE) ? ' Okkaras pärlemor börjar lysa i er packning.' : '';
  return scene(
    'drakensal',
    `${opening}\n\nDen tredje frågan dröjer tills hela berget blir stilla. ”Vad är seger”, säger draken till slut, ”om den lämnar världen fattigare?”${glow}`,
    [
      go('together', '”Seger är när ingen längre måste bära bördan ensam.”', 'ed10_gift'),
      go('reward', '”Seger är att riket blir tryggt – och att vi får vår belöning.”', 'ed10_nogift'),
      go('attack', 'Anfall draken medan den är fjättrad', 'ed10_combat'),
    ],
    { rules: [{ pattern: '(ensam|tillsammans|dela|bära|börda)', next: 'ed10_gift' }], customNext: 'ed10_nogift' },
  );
}

function brummaStays(ctx: Ctx): string {
  if (!isAlly(ctx, 'brumma')) return '';
  const knorv = isAlly(ctx, 'knorv') ? ' Knorv sätter sig vid hennes fot och vägrar lämna sin vän.' : '';
  return `\n\nBrumma stannar kvar och stöder valvets spruckna tak. ”Jag samlar stjärnor”, säger hon. ”En del får man hålla uppe åt andra.”${knorv}`;
}

function heartstoneExit(ctx: Ctx): ChoiceTemplate[] {
  if (hasItem(ctx, ITEM_GOLDEN_SCALE) && hasItem(ctx, ITEM_NACRE) && hasItem(ctx, ITEM_PLATE)) {
    return [go('passage', 'Använd silverplattan, pärlemorn och det gyllene fjället för att öppna en passage', 'ed11_passage')];
  }
  const easy = isAlly(ctx, 'brumma') && !hasFlag(ctx, 'chain_torn');
  return [
    check('dig', 'Gräv er ut genom rasmassorna', 'De starkaste tillsammans', 'Styrka', easy ? 'NORMAL' : 'HARD', 'ed11_dug', 'ed11_cavein'),
  ];
}

function oathChoices(ctx: Ctx): ChoiceTemplate[] {
  if (hasFlag(ctx, 'king_listened')) return [go('oath', 'Be kungen sluta en ny ed inför alla', 'ed18_oath')];
  return [
    check('oath', 'Övertyga kungen att sluta en ny ed inför alla', 'Den som talar för gruppen', 'Övertalning', 'NORMAL', 'ed18_oath', 'ed18_refuses'),
  ];
}

function ending(ctx: Ctx, teach: boolean): SceneTemplate {
  const victory = hasFlag(ctx, 'new_oath');
  const lesson = teach
    ? '\n\nNi visar den resande hur man skiljer spåren åt och lagar ugnsstenen. Sedan skriver ni ned varje etapp av resan: vilka ni mött, vad ni tagit fel om och vem som hjälpte er på vägen. Berättelsen börjar inte med en strid, utan med en klocka som tystnat.'
    : '\n\nDen resande går därifrån utan svar, och ni undrar länge efteråt hur lätt en ny osanning kan börja – även i fredstid.';
  const shared = hasFlag(ctx, 'shared_reward') ? '\n\nDe brända gårdarna byggs upp igen, betalda med kungens guld och ert.' : '';
  const finale = victory
    ? `\n\nNär nästa vår kommer stiger en drake över Lindås en tidig morgon. Ingen gömmer sig. Varkhyl låter ett gyllene fjäll falla framför smedjan; på undersidan finns en krona som vilar i en öppen hand. ”Det finns alltid mer att laga”, säger ni och tänder ässjan.${hasFlag(ctx, 'dragon_wounded') ? ' Draken flyger fortfarande lite snett efter striden i berget – men den flyger.' : ''}`
    : '\n\nKyrkklockan i Lindås hänger tyst. Ibland, när det blåser från bergen, hörs ett avlägset vrål som ingen riktigt vet hur man ska tolka.';
  return {
    type: 'ENDING',
    keySceneId: 'sistaeden',
    text: `${endingText(ctx, victory ? 'VICTORY' : 'COMPROMISE')}${lesson}${shared}${finale}`,
    choices: [],
    storyChanges: [],
  };
}

// ---------------------------------------------------------------- the scene graph

export const OATH_SCENE_TEMPLATES: Record<string, TemplateFn> = {
  // ------------------------------------------------ 1. Klockan som slutade ringa
  ed1: (ctx) =>
    scene(
      'lindas',
      `${ctx.adventure.hook}\n\n${ctx.adventure.introText}\n\n${partyNames(ctx)} står bland byborna vid brunnen när fogden Torvald läser kungens bud från rådhustrappan: draken Varkhyl har vaknat på Eldberget, tre gårdar har brunnit och handelsvägen är stängd. Den som besegrar odjuret och bär bevis till hovet får hundra guldkronor. Folk talar om svärd och hjältar – men ingen anmäler sig. Utom ni.`,
      [
        check('ash', 'Undersök askan', 'Den med skarpast blick', 'Uppmärksamhet', 'EASY', 'ed1_ash', 'ed1_ash_fail'),
        go('inn', 'Gå till värdshuset Gyllene Gäddan och lyssna efter rykten', 'ed1_inn'),
      ],
      {
        changes: enterKeyScene('lindas'),
        board: 'Ställ era pjäser vid brunnen i Lindås.',
        rules: [{ pattern: '(värdshus|gädda|rykt)', next: 'ed1_inn' }],
        customNext: 'ed1_road',
      },
    ),

  ed1_ash: () =>
    scene(
      'lindas',
      'Askan är fel. Den luktar salmiak och våt sten, inte eld. Ett spår ljuger aldrig – men ibland berättar det en annan historia än man väntar sig. När ni säger det högt skrattar fogden.',
      [go('inn', 'Gå till värdshuset för att höra mer', 'ed1_inn'), go('leave', 'Packa bröd och lämna byn', 'ed1_road')],
      { changes: [clue(CLUE_ASH)] },
    ),

  ed1_ash_fail: () =>
    scene(
      'lindas',
      'Askan sticker i ögonen och fastnar i halsen. Ni kan inte avgöra mer än att den är kall – märkligt kall för att komma från en eld.',
      [go('inn', 'Gå till värdshuset för att höra mer', 'ed1_inn'), go('leave', 'Packa bröd och lämna byn', 'ed1_road')],
    ),

  ed1_inn: () =>
    scene(
      'lindas',
      'På värdshuset Gyllene Gäddan sitter en kartsäljare med en hög kartor som ingen vill köpa. Hon pekar på en fläck intill Eldberget: ”Det där är inget rökmärke. Det är ett gammalt flodmärke. Någon har ritat om kartorna.” Värdshusvärden varnar för trollen i Röda skogen och för jätten i Stenpasset.\n\nUtanför fönstret sitter en gammal man med silvergrått skägg och en käpp av mörkt trä. ”Om ni ska till draken”, säger han, ”behöver ni någon som minns varför den en gång fick leva.” Han kallar sig Alrik.',
      [go('leave', 'Låt Alrik följa med och ge er av före gryningen', 'ed1_road')],
      { changes: [clue(CLUE_MAPS), setNpc('alrik', 'NEUTRAL')] },
    ),

  ed1_road: (ctx) => {
    const metAlrik = attitudeOf(ctx, 'alrik') !== undefined;
    const alrik = metAlrik
      ? ''
      : 'Vid den sista vägstenen hinner en gammal man med käpp ifatt er. Han kallar sig Alrik och vill följa med – han säger att han minns varför draken en gång fick leva.\n\n';
    return scene(
      'lindas',
      `${alrik}Från dikeskanten följer en liten flicka er med blicken. Hon heter Tilda och håller en svart fjäder mot bröstet. ”Min bror Jon försvann vid bron”, säger hon. ”En man i kungens färger tog honom.”\n\nAlrik bleknar när han ser fjädern. Det är ingen fågelfjäder utan en tunn skiva från en drakvinge. På undersidan är ett tecken bränt i silver: en krona med sju taggar.`,
      [go('promise', 'Lova Tilda att leta efter Jon och följ landsvägen', 'ed2'), go('ask', 'Fråga Alrik vad tecknet betyder', 'ed1_alrik')],
      {
        changes: [item(ITEM_FEATHER), clue(CLUE_CROWN), ...(metAlrik ? [] : [setNpc('alrik', 'NEUTRAL')])],
        board: 'Flytta era pjäser ut på landsvägen.',
      },
    );
  },

  ed1_alrik: () =>
    scene(
      'lindas',
      '”Inte här”, säger Alrik och sluter handen om något i fickan. ”Inte än.” Han går resten av förmiddagen under tystnad, och flera gånger ser ni honom stanna och stirra på vägstenarna.',
      [go('on', 'Följ vägen österut', 'ed2')],
      { changes: [setNpc('alrik', 'WARY')] },
    ),

  // ------------------------------------------------ 2. Den gamla mannens hemlighet
  ed2: (ctx) =>
    scene(
      'vagtullen',
      `Vid den tredje milstenen låter Alrik alla stanna. Stenen står fel i förhållande till solen: på de nya kartorna går vägen rakt österut, men äldre stigar leder söderut mot en sjö.${when(attitudeOf(ctx, 'alrik') === 'WARY', ' Han undviker era blickar.')}\n\nTill slut berättar han. Han var en gång skrivare åt kungens far och såg en avskrift av Drakeden – en överenskommelse mellan kronan, bergets väktare och havets folk. Den försvann ur arkiven samma år som Edvard besteg tronen. ”Sanningen gjorde mig feg”, säger han och visar handflatan: ett ärr i form av en krona med sju taggar.\n\nI leran bredvid vägen syns små stövelspår och avtryck efter en tung kedja. De leder bort från landsvägen.`,
      [go('follow', 'Följ spåren', 'ed2_toll'), go('road', 'Håll er till landsvägen – draken går först', 'ed2_road_on')],
      {
        changes: [...enterKeyScene('vagtullen'), clue(CLUE_OATH), setNpc('alrik', 'FRIENDLY')],
        board: move(ctx, 'vagtullen'),
        rules: [{ pattern: '(spår|följ|jon|pojke)', next: 'ed2_toll' }],
        customNext: 'ed2_road_on',
      },
    ),

  ed2_toll: () =>
    scene(
      'vagtullen',
      'Spåren slutar vid en övergiven vägtull. Bakom en lucka sitter en pojke bunden – Jon, hungrig men oskadd. Två män i kungliga mantlar har lämnat honom där medan de rider efter fler fångar. Luckan är låst med en grov kedja.',
      [
        check('break', 'Bryt upp låset', 'Den starkaste', 'Styrka', 'EASY', 'ed2_freed', 'ed2_hunters'),
        check('pick', 'Dyrka upp låset tyst', 'Den med fingertoppskänsla', 'Smidighet', 'NORMAL', 'ed2_freed', 'ed2_hunters'),
      ],
      { changes: [setNpc('jon', 'WARY')], board: 'Ställ en pjäs för Jon vid vägtullen.', customNext: 'ed2_hunters' },
    ),

  ed2_hunters: () =>
    combat(
      'vagtullen',
      'Kedjan skramlar för högt. Hovslag närmar sig – skattjägarna är tillbaka, med svärden dragna.\n\nSkattjägarna är två, vana och elaka, men de vill helst inte dö för någon annans guld: när den första faller funderar den andra på att fly.',
      'Ställ två fiendepjäser vid vägtullens grind.',
      { WON: 'ed2_freed', FLED: 'ed2_freed', LOST: 'ed2_sera_rescue' },
    ),

  ed2_freed: () =>
    scene(
      'vagtullen',
      'Jon gnuggar handlederna. Skattjägarna, säger han, frågade efter barn som hittat svarta fjädrar. Bakom väggen ligger deras säck: stulna mynt, ett pärlemorskal och en bok inslagen i grått tyg.\n\nBoken visar teckningar av tre portar – under havet, på berget och i palatsets källare – förbundna med en linje. Längst ned står: Den som äger hjärtstenen äger också drakens eld. Alrik stänger boken med darrande fingrar. ”De söker vägen till hjärtstenen.”',
      [go('back', 'Gå tillbaka till vägskälet med Jon', 'ed2_sera')],
      { changes: [setNpc('jon', 'FRIENDLY'), flag('jon_rescued'), item(ITEM_BOOK), item(ITEM_SHELL), clue(CLUE_HEARTSTONE)] },
    ),

  ed2_sera_rescue: (ctx) => ({
    ...seraScene(
      ctx,
      'Skattjägarna slår er till marken och sliter åt sig säcken. Då dundrar en ryttare in från vägskälet med manteln fladdrande, och männen flyr – i sådan brådska att de tappar en bok inslagen i grått tyg. Jon är fri, men mynten och allt annat i säcken är borta.\n\nRyttaren hoppar av hästen. Hon heter Sera och säger att hon är läkekunnig, men hon rider som en soldat.',
      [setNpc('jon', 'FRIENDLY'), flag('jon_rescued'), item(ITEM_BOOK), clue(CLUE_HEARTSTONE)],
    ),
    boardInstruction: DAMAGE,
  }),

  ed2_road_on: () =>
    scene(
      'vagtullen',
      'Ni håller er till landsvägen. Bakom er försvinner stövelspåren i leran, och Alrik ser sig över axeln mer än en gång. Vid vägskälet kommer en ensam ryttare i slitna kläder emot er.',
      [go('meet', 'Vänta in ryttaren', 'ed2_sera')],
      { changes: [flag('jon_lost')] },
    ),

  ed2_sera: (ctx) =>
    seraScene(
      ctx,
      'Vid vägskälet möter ni en ryttare i slitna kläder. Hon presenterar sig som Sera och påstår att hon är läkekunnig – men hon rider som en soldat, och svärdsfästet under manteln är välputsat.',
    ),

  ed2_trust: () =>
    scene(
      'vagtullen',
      'Sera nickar kort, som om hon inte väntat sig förtroende. Hon delar ut förband ur sadelväskan och lär er hur kungens patruller brukar röra sig.',
      [go('on', 'Bryt upp mot Röda skogen', 'ed3')],
      { changes: [setNpc('sera', 'ALLIED')] },
    ),

  // ------------------------------------------------ 3. Trollet under den röda bron
  ed3: (ctx) =>
    scene(
      'rodabron',
      'Röda skogens träd böjer sig så tätt över vägen att dagsljuset blir kopparfärgat. Vid ån står en stenbro, och under den hörs ett djupt mullrande. En väldig hand sticker upp mellan de mossiga blocken.\n\nFram kliver ett troll med en krans av svampar över pannan och en näsa som en potatis. ”Betalning”, säger trollet. ”Jag heter Knorv. Vägen kostar en sann historia – från var och en av er.”',
      [
        go('truth', 'Berätta något sant (varje spelare berättar något om sin rollperson)', 'ed3_truth'),
        go('attack', 'Anfall trollet', 'ed3_combat'),
        check('sneak', 'Smyg över ån längre ned', 'Alla', 'Smidighet', 'HARD', 'ed3_sneak', 'ed3_combat'),
      ],
      {
        changes: [...enterKeyScene('rodabron'), setNpc('knorv', 'WARY')],
        board: `${move(ctx, 'rodabron')} Ställ trollets pjäs under bron.`,
        rules: [{ pattern: '(sann|berätta|historia|sanning)', next: 'ed3_truth' }],
        customNext: 'ed3_truth',
      },
    ),

  ed3_truth: () =>
    scene(
      'rodabron',
      'En efter en berättar ni. När turen kommer till Alrik säger han tyst att han varit med om att förstöra en ed som skyddade hela riket. Trollet flyttar långsamt sin hand från vägen. ”Äntligen”, säger det, ”en historia som kostar något.”\n\nKnorv tar er till sin håla full av borttappade ting. På väggen hänger en bild av en drake, en jätte och en bläckfisk – de gamla väktarna: eld, sten och djup. ”Draken brinner för att någon drar i kedjan”, säger Knorv. ”Det är inte samma sak som att den vill bränna.”',
      [go('invite', 'Fråga om Knorv vill följa med', 'ed3_bell'), go('leave', 'Tacka och gå vidare mot Stenpasset', 'ed4')],
      { changes: [setNpc('knorv', 'FRIENDLY'), clue(CLUE_GUARDIANS)] },
    ),

  ed3_bell: () =>
    scene(
      'rodabron',
      '”Ni saknar någon som kan höra berget”, säger Knorv. ”En jätte. Men jättar lyssnar inte till kungabud.” Trollet följer gärna med – om det får behålla allt som ingen annan vill ha. Efter en skriftlig lista över möjliga fynd väljer det sitt första: en rostig bjällra utan kläpp. När Knorv skakar den svarar en ton inifrån skogen. ”Det där är en portklocka”, viskar Alrik.\n\nUnder natten ser ni en lykta på andra sidan ån. En skattjägare skriver något på ett pergament och försvinner. Någon följer era spår.',
      [go('on', 'Följ Knorv mot Stenpasset', 'ed4')],
      { changes: [setNpc('knorv', 'ALLIED'), item(ITEM_BELL)] },
    ),

  ed3_combat: () =>
    combat(
      'rodabron',
      'Knorv vrålar så att bron skakar.\n\nTrollet är segt och starkt men slåss under bron där det är trångt: den som står uppe på bron kan inte nås av dess långa armar.',
      'Ställ trollets pjäs under bron och era pjäser vid brofästet.',
      { WON: 'ed3_won', FLED: 'ed3_fled', LOST: 'ed3_lost' },
      [setNpc('knorv', 'HOSTILE')],
    ),

  ed3_won: () =>
    scene(
      'rodabron',
      'Knorv sätter sig tungt i ån och gnider sin potatisnäsa. ”Ni fick passera”, muttrar trollet. ”Men ni fick inte veta något.” Det försvinner under bron, och ni hör en ensam bjällra ringa någonstans i skogen.',
      [go('on', 'Gå vidare mot Stenpasset', 'ed4')],
      { changes: [setNpc('knorv', 'WARY')] },
    ),

  ed3_fled: () =>
    scene(
      'rodabron',
      'Ni springer nedströms och vadar över där ån är grund. Kläderna är genomblöta, och Knorvs svordomar ekar länge mellan träden.',
      [go('on', 'Vrid ur kläderna och gå vidare', 'ed4')],
      { changes: [flag('soaked')] },
    ),

  ed3_lost: () =>
    scene(
      'rodabron',
      'Knorv lyfter er en och en och sätter er försiktigt ned på andra sidan bron. ”Där”, säger trollet. ”Nu har ni betalat med stolthet i stället.” Det är förödmjukande, men ni lever.',
      [go('on', 'Gå vidare mot Stenpasset', 'ed4')],
      { board: DAMAGE },
    ),

  ed3_sneak: () =>
    scene(
      'rodabron',
      'Ni smyger över ån längre ned medan trollet snarkar under bron. Mitt i forsen ligger en rostig bjällra utan kläpp, fastkilad mellan två stenar. När ni skakar den svarar en ton inifrån skogen.',
      [go('on', 'Stoppa bjällran i packningen och gå vidare', 'ed4')],
      { changes: [item(ITEM_BELL)] },
    ),

  // ------------------------------------------------ 4. Jätten som samlade stjärnor
  ed4: (ctx) =>
    scene(
      'stjarndalen',
      `Stenpasset börjar med en brant stig och slutar i en dal där varje klippa liknar en sovande rygg.${when(isAlly(ctx, 'knorv'), ' Knorv ropar namnet Brumma över ravinen.')} Ur dimman stiger en jätte, högre än de största furorna, med hår som grå mossa. Med en pensel av björkris målar hon vita prickar på klippblocken. ”Stjärnor”, förklarar hon. ”När himlen gömmer dem får marken låna några.”\n\nNär hon hör drakens namn rycker hon till. Hon förankrade en gång Eldbergets hjärtsten med sina egna händer – och nu känner hon att någon hamrar sönder den underifrån.`,
      [
        go('paint', 'Hjälp Brumma att måla stjärnor och fråga om berget', 'ed4_paint'),
        check('ask', 'Be Brumma följa med till Eldberget', 'Den mest vältaliga', 'Övertalning', isAlly(ctx, 'knorv') ? 'EASY' : 'NORMAL', 'ed4_ally', 'ed4_refuse'),
        go('sneak', 'Smyg förbi längs ravinen', 'ed4_pass'),
      ],
      {
        changes: [...enterKeyScene('stjarndalen'), setNpc('brumma', 'NEUTRAL')],
        board: `${move(ctx, 'stjarndalen')} Ställ en stor pjäs för jätten.`,
        rules: [{ pattern: '(stjärn|måla|hjälp)', next: 'ed4_paint' }],
        customNext: 'ed4_paint',
      },
    ),

  ed4_paint: () =>
    scene(
      'stjarndalen',
      'Ni målar stjärnor tills händerna är vita av kalk. Brumma tar er till en grotta vars tak lyser som natthimlen. Där sjunger stenplattorna när hon knackar på dem, och tre gångar leder bort: mot havet, mot berget och mot kungens slott.\n\nHon har lovat sin mor att aldrig svika de små varelserna i dalen. Men när hon ser den svarta fjädern säger hon tyst att den kan ha slitits loss av hjärtstenens kedjor. Det är ett nödrop.',
      [go('ask', 'Be henne följa med', 'ed4_ally')],
      { changes: [setNpc('brumma', 'FRIENDLY')] },
    ),

  ed4_ally: () =>
    scene(
      'stjarndalen',
      'Brumma ser länge på sina målade klippor. Till slut kallar hon på tre yngre jättar, som lovar att hålla passen stängda för skattjägarna. Sedan går hon med er – bredvid vägen, inte på den – och bär kärran över raviner som annars hade tagit en dag att runda.\n\nVid ett uråldrigt stenaltare lägger hon örat mot stenen. ”Hjärtstenen räcker inte länge till”, säger hon. ”Om ni dödar draken släpper ni lös elden ändå. Först måste ni finna vem som håller kedjans andra ände.” Hon lägger en glittrande stjärnsten i er hand.',
      [go('on', 'Ta vägen mot kusten', 'ed5')],
      { changes: [setNpc('brumma', 'ALLIED'), item(ITEM_STARSTONE), clue(CLUE_CHAIN)] },
    ),

  ed4_refuse: () =>
    scene(
      'stjarndalen',
      '”Jag kan inte lämna de små”, säger Brumma och vänder sig bort. Men när ni går ger hon er en glittrande sten ur sin säck. ”Om ni når hjärtstenen – lägg den där. Då är jag med er ändå.”',
      [go('on', 'Ta vägen mot kusten', 'ed5')],
      { changes: [setNpc('brumma', 'FRIENDLY'), item(ITEM_STARSTONE)] },
    ),

  ed4_pass: () =>
    scene(
      'stjarndalen',
      'Ni smyger längs ravinkanten medan jätten målar. En sten lossnar under en stövel och rullar ned i dalen. Brumma ser bara upp mot er, sorgset, och fortsätter måla. Ni når kusten utan hennes hjälp.',
      [go('on', 'Ta vägen mot kusten', 'ed5')],
      { changes: [setNpc('brumma', 'WARY')] },
    ),

  // ------------------------------------------------ 5. Fyrens släckta öga
  ed5: (ctx) =>
    scene(
      'fagelvik',
      `Vägen till kusten slingrar sig genom saltängar där fåglarna flyger ovanligt lågt. Vid Fågelviks hamn står fyren mörk, fast natten redan har fallit. Hamnmästaren Rurik möter er med bister min: hans fiskare har försvunnit på lugnt vatten, och något väldigt har rört sig under kölarna.${when(isAlly(ctx, 'brumma'), ' När han ser Brumma vägrar han först släppa in er i byn.')}`,
      [
        go('help', 'Hjälp byn: vårda de sjuka och laga den trasiga vinschen', 'ed5_help'),
        check('tower', 'Undersök den släckta fyren', 'Den som undersöker fyren', 'Uppmärksamhet', 'NORMAL', 'ed5_clue', 'ed5_sail'),
        go('sail', 'Låna en båt och sätt segel direkt', 'ed5_sail'),
      ],
      { changes: [...enterKeyScene('fagelvik'), setNpc('rurik', 'WARY')], board: move(ctx, 'fagelvik') },
    ),

  ed5_help: () =>
    scene(
      'fagelvik',
      'Ni arbetar till långt efter midnatt. Efteråt får ni nattlogi i ett båthus, och Rurik visar er fyrens mekanism: någon har stulit den blå kristall som höll lågan klar. I trappan finns fingeravtryck i sot – alldeles för fina för en sjöman med grova händer.\n\nPå hamnens äldsta sjökort bär området under den nya farleden namnet Djupets trädgård.',
      [go('sail', 'Sätt segel i gryningen', 'ed5_sail')],
      { changes: [setNpc('rurik', 'FRIENDLY'), clue(CLUE_CRYSTAL)] },
    ),

  ed5_clue: () =>
    scene(
      'fagelvik',
      'I fyrens trappa hittar ni fingeravtryck i sot, alldeles för fina för en sjöman, och ett tomt fäste där en blå kristall en gång satt. Någon släckte fyren med avsikt.',
      [go('sail', 'Låna en båt och sätt segel', 'ed5_sail')],
      { changes: [clue(CLUE_CRYSTAL)] },
    ),

  ed5_sail: (ctx) => {
    const shell = hasItem(ctx, ITEM_SHELL);
    const choices: ChoiceTemplate[] = [];
    if (shell) choices.push(go('shell', 'Håll upp pärlemorskalet från vägtullen', 'ed5_okkara'));
    choices.push(
      check('rhythm', 'Slå en rytm på relingen och vänta på svar', 'Den som lyssnar bäst', 'Visdom', 'NORMAL', 'ed5_okkara', 'ed5_galley'),
      go('flee', 'Vänd båten och ro mot land', 'ed5_galley'),
    );
    return scene(
      'fagelvik',
      'Havet är stilla tills en svart arm stiger ur vattnet och smeker relingen. Långt under ytan öppnas ett öga stort som ett fönster, och en enorm bläckfisk lyfter sig över båten. Armarna är fulla av gamla snäckskal – och märken efter järnringar.\n\nAlrik har talat om ett gammalt språk av rytmer.',
      choices,
      {
        changes: [setNpc('okkara', 'WARY')],
        board: 'Ställ båten på havet utanför Fågelvik och en stor pjäs för bläckfisken bredvid.',
        rules: [{ pattern: '(rytm|slå|knacka|skal|pärlemor)', next: 'ed5_okkara' }],
        customNext: 'ed5_galley',
      },
    );
  },

  ed5_okkara: () =>
    scene(
      'fagelvik',
      'Bläckfisken stannar. En djup ton vibrerar genom skrovet. Ni slår tre gånger, och den svarar två – den har förstått att ni försöker tala.\n\nHon kallas Okkara, Djupets minne. På vattenytan flimrar bilder: ett undervattenspalats, en kristall som stjäls från fyren och en man med en ring av sju taggar. Sedan en drake med kedjor runt bröstet.\n\nDå närmar sig en kunglig galär med mörka segel. Okkara drar er båt under en våg utan att låta den sjunka; vattnet välver sig kring er som en glaskupol tills galären har passerat. Sedan räcker hon fram en blek pärla där en stig längs havsbotten syns – och tecknar tydligt vad ni måste göra: återtända fyren.',
      [go('back', 'Ro tillbaka till fyren', 'ed6')],
      { changes: [setNpc('okkara', 'FRIENDLY'), item(ITEM_PEARL), clue(CLUE_RING)] },
    ),

  ed5_galley: () =>
    scene(
      'fagelvik',
      'Innan ni hunnit förstå varandra dyker en kunglig galär med mörka segel upp. Kaptenen ropar åt er att lämna över kartorna och den gamle mannen. Bläckfisken sjunker undan – men i sista stund drar den er båt under en våg, och vattnet välver sig kring er som en glaskupol tills galären har passerat. När ni flyter upp ligger en blek pärla i båtens botten.',
      [go('back', 'Ro tillbaka till fyren', 'ed6')],
      { changes: [setNpc('okkara', 'NEUTRAL'), item(ITEM_PEARL)] },
    ),

  // ------------------------------------------------ 6. Bläckfiskens trädgård
  ed6: (ctx) => {
    const choices: ChoiceTemplate[] = [];
    if (hasItem(ctx, ITEM_BELL)) choices.push(go('bell', 'Ring portklockan under lampans tomma kupol', 'ed6_open'));
    if (isAlly(ctx, 'brumma')) choices.push(go('brumma', 'Be Brumma låta fyrens sten sjunga', 'ed6_open'));
    choices.push(check('pearl', 'Håll pärlan mot ljusöppningen', 'Den som håller pärlan', 'Visdom', 'NORMAL', 'ed6_open', 'ed6_dark'));
    return scene(
      'djupet',
      'Tillbaka vid fyren lägger ni fram en plan som låter fullständigt vansinnig: tända fyren utan kristall och sedan gå till fots ned i havet. Rurik blåser genom näsan, men han låser upp tornet åt er.',
      choices,
      {
        changes: [...enterKeyScene('djupet')],
        board: 'Ställ era pjäser vid fyren – snart går ni ned i havet.',
        customNext: 'ed6_dark',
      },
    );
  },

  ed6_dark: () =>
    scene(
      'djupet',
      'Pärlan glimmar svagt, men fyren förblir mörk. Ni försöker igen och igen, tills en gammal fiskare kliver upp för trappan med en oljelampa. ”Ibland behöver ljus bara hjälp att komma igång”, säger hon.',
      [go('again', 'Försök en gång till med fiskarens lampa', 'ed6_open')],
    ),

  ed6_open: (ctx) =>
    scene(
      'djupet',
      'Ett blått sken fyller tornet, först svagt och sedan så starkt att hela hamnen badar i det. Ute på havet öppnas en strimma av vatten, som om två osynliga händer drog isär ett tygstycke. Mellan våggardinerna ligger en stig av vit sand.\n\nNi går mellan vattenväggar där fiskar glider förbi som stjärnor. Stigen slutar i en trädgård av lysande korall. Där sitter fiskaren Lea, fastklämd under en rasad stenbåge, bredvid en rostig kedja som slingrar sig kring ett stenhjul.',
      [
        check('lift', 'Lyft stenbågen och befria Lea', 'De starkaste tillsammans', 'Styrka', isAlly(ctx, 'brumma') ? 'EASY' : 'NORMAL', 'ed6_lock', 'ed6_lift_hurt'),
      ],
      { board: `${move(ctx, 'djupet')} Ställ ut ett stenhjul och en pjäs för Lea.`, customNext: 'ed6_lift_hurt' },
    ),

  ed6_lift_hurt: () =>
    scene(
      'djupet',
      'Stenbågen glider och klämmer en arm innan ni får loss Lea. Det gör ont, men hon är fri.',
      [go('on', 'Undersök stenhjulet', 'ed6_lock')],
      { board: DAMAGE },
    ),

  ed6_lock: (ctx) => {
    const choices: ChoiceTemplate[] = hasItem(ctx, ITEM_STARSTONE)
      ? [go('place', 'Lägg pärlan och stjärnstenen i fördjupningarna', 'ed6_solved')]
      : [go('place', 'Lägg pärlan i djupets fördjupning', 'ed6_partial')];
    choices.push(go('tear', 'Slit av kedjan med våld', 'ed6_tear'));
    return scene(
      'djupet',
      'Lea berättar att män från galären kom hit för att fästa en ny länk vid den gamla kedjan. De kallade arbetet kungens rätt att styra elementen. När Okkara försökte hindra dem skadade de hennes armar med järnkrokar.\n\nKedjan är byggd som ett lås: sliter ni av den kan trycket från berget öka. I stenhjulets mitt finns tre fördjupningar – en för djupet, en för berget och en för elden.',
      choices,
      { changes: [flag('lea_rescued')], rules: [{ pattern: '(slit|bryt|krossa)', next: 'ed6_tear' }] },
    );
  },

  ed6_solved: () =>
    scene(
      'djupet',
      'Pärlan lyser i djupets fördjupning och stjärnstenen i bergets. En del av kedjan blir tunnare tills den ligger lös på sanden – men låset förblir stängt. Den tredje fördjupningen är tom.\n\nOkkara visar bilden av ett drakfjäll, helt och glödande: den svarta fjädern räcker inte, det behövs en frivillig gåva från draken själv. Hon ger er ett stycke av sitt eget pärlemor som skydd mot salt och mörker – och en sista bild: kanslern Malverin håller upp ett förfalskat bevis för kungen, som skriver under.',
      [go('on', 'Följ Lea hem till Fågelvik och fortsätt norrut', 'ed7')],
      {
        changes: [dropItem(ITEM_PEARL), dropItem(ITEM_STARSTONE), item(ITEM_NACRE), clue(CLUE_FORGERY), flag('lock_loosened')],
      },
    ),

  ed6_partial: () =>
    scene(
      'djupet',
      'Pärlan sjunker in i djupets fördjupning och lyser. Bergets och eldens fördjupningar förblir mörka, och kedjan rör sig inte. Okkara visar två bilder: en jätte med en säck stjärnor och ett glödande drakfjäll.\n\nHon ger er ett stycke av sitt pärlemor och en sista bild: kanslern Malverin håller upp ett förfalskat bevis för kungen, som skriver under.',
      [go('on', 'Följ Lea hem till Fågelvik och fortsätt norrut', 'ed7')],
      { changes: [dropItem(ITEM_PEARL), item(ITEM_NACRE), clue(CLUE_FORGERY)] },
    ),

  ed6_tear: () =>
    scene(
      'djupet',
      'Ni sliter och bänder tills en länk brister med en smäll. Hela havsbotten skälver, och långt borta i norr dånar det från Eldberget. Okkara drar er hastigt upp mot ytan. Hon ger er ett stycke pärlemor – men hennes stora ögon är mörka av oro.',
      [go('on', 'Följ Lea hem till Fågelvik och fortsätt norrut', 'ed7')],
      { changes: [flag('chain_torn'), item(ITEM_NACRE), setNpc('okkara', 'WARY')] },
    ),

  // ------------------------------------------------ 7. Marknaden utan skuggor
  ed7: (ctx) =>
    scene(
      'morkbro',
      `Ni fortsätter norrut till staden Mörkbro. Trots den starka solen har ingen människa någon skugga. På torget säljs amuletter mot drakeld, och stadens gamla solur står stilla. Under solurets stenplatta finns ett tomrum som suger åt sig ljuset – och en tunnel mot stadshuset.${when(hasFlag(ctx, 'jon_rescued'), '\n\nMörkbro ligger bara en dagsfärd från Lindås. En vänlig kurir erbjuder sig att följa Jon hem. Pojken ger er ett brev till sin syster och kramar er alla innan han rider iväg.')}`,
      [
        go('tunnel', 'Smyg ned i tunneln i natt', 'ed7_machine'),
        check('ask', 'Fråga runt på marknaden först', 'Den mest vältaliga', 'Övertalning', 'NORMAL', 'ed7_rumor', 'ed7_machine'),
      ],
      { changes: enterKeyScene('morkbro'), board: move(ctx, 'morkbro') },
    ),

  ed7_rumor: () =>
    scene(
      'morkbro',
      'En gammal kvinna vid amulettståndet viskar att lärlingen Eno går ned under soluret varje kväll och kommer upp blek och förvirrad. ”Han har slutat känna igen sin egen gata”, säger hon.',
      [go('tunnel', 'Smyg ned i tunneln i natt', 'ed7_machine')],
    ),

  ed7_machine: (ctx) => {
    const warning = isAlly(ctx, 'knorv')
      ? 'På en liten dörr står en varning på trollsviska, och Knorv översätter: ”Den här maskinen äter minnen. Inte bara ljus.”'
      : 'På en liten dörr står en varning som ni inte kan läsa. ”Den äter minnen”, viskar Eno. ”Jag minns inte min mors ansikte längre.”';
    return scene(
      'morkbro',
      `Tunneln mynnar i ett rum fullt av speglar. I mitten står en apparat av silver och svart sten som fångar varje ljusstråle. Vid den arbetar en lärling, knappt äldre än Jon. Han heter Eno och blir rädd när han ser er.\n\nMalverins män betalar honom för att hålla maskinen igång – de har sagt att den skyddar staden mot draken. I själva verket stjäl den värme från husen och skickar den genom ledningar mot Eldberget. ${warning}`,
      [
        check('careful', 'Stäng tillförseln och plocka isär maskinen försiktigt', 'Den som förstår mekanik bäst', 'Kunskap', 'NORMAL', 'ed7_stopped', 'ed7_sparks'),
        go('smash', 'Slå sönder maskinen', 'ed7_smashed'),
      ],
      {
        changes: [setNpc('eno', 'WARY')],
        board: 'Ställ en pjäs för Eno vid maskinen under soluret.',
        rules: [{ pattern: '(slå|krossa|förstör)', next: 'ed7_smashed' }],
        customNext: 'ed7_stopped',
      },
    );
  },

  ed7_stopped: () =>
    scene(
      'morkbro',
      'Ni stänger tillförseln, lossar ledningarna och ritar av tecknen innan den svarta stenen lyfts ur sitt fäste. Skuggorna återvänder; för första gången på länge ser stadens invånare sina egna konturer på marken.\n\nEno ber att få göra rätt för sig. Han kan läsa Malverins ingenjörsmärken bättre än någon annan.',
      [go('on', 'Ta med Eno och gå upp på gatan', 'ed7_signal')],
      { changes: [setNpc('eno', 'ALLIED'), clue(CLUE_MEMORY)] },
    ),

  ed7_sparks: () =>
    scene(
      'morkbro',
      'En ledning slits loss och sprutar blå gnistor. Eno kastar sig fram och stänger huvudventilen i sista stund. Maskinen tystnar och skuggorna återvänder, men ni har lärt er en läxa: det här är inget man plockar isär på en höft. Eno stannar kvar vid er sida.',
      [go('on', 'Gå upp på gatan med Eno', 'ed7_signal')],
      { changes: [setNpc('eno', 'FRIENDLY'), clue(CLUE_MEMORY)], board: 'Den som stod närmast tar lätt skada enligt era regler.' },
    ),

  ed7_smashed: () =>
    scene(
      'morkbro',
      'Speglarna splittras och den svarta stenen spricker med ett skrik som ekar genom hela staden. Skuggorna återvänder – men Eno flyr gråtande upp genom tunneln, och ni hinner aldrig fråga vad han visste.',
      [go('on', 'Gå upp på gatan', 'ed7_signal')],
      { changes: [flag('machine_smashed')] },
    ),

  ed7_signal: () =>
    scene(
      'morkbro',
      'På stadshusets tak brinner en signaleld – den tändes i samma stund som maskinen tystnade. Kanslern är varnad. ”Vi kan inte smyga hela vägen till sanningen”, säger Alrik. Vid horisonten glöder Eldberget starkare än förut.',
      [go('on', 'Vandra upp mot de höga hedarna', 'ed8')],
      { changes: [flag('malverin_warned')] },
    ),

  // ------------------------------------------------ 8. Ett löfte i askregnet
  ed8: (ctx) => {
    const silver = isFriend(ctx, 'eno')
      ? 'Eno undersöker flingorna med ett förstoringsglas och hittar små korn av silver. ”Maskinerna mal hjärtstenen till damm”, säger han.'
      : 'När ni gnuggar flingorna mellan fingrarna glittrar små korn av silver.';
    return scene(
      'askhedarna',
      `Askregnet börjar när ni når de höga hedarna. Det faller som torra, grå snöflingor som smälter mot huden. ${silver}\n\nDär berget delar sig i tre står en minnessten med två namn: Brummas mor och Varkhyl. Ingen ristar namn bredvid ett odjur man alltid har fruktat.\n\nUnder stenens tak berättar Alrik till slut hela sanningen. För trettiotre år sedan förseglade han själv eden i kungens arkiv, på order av Edvards far – och senare tvingade Malverin honom att ljuga om vad den innehöll. Väktarna tvingades aldrig i tjänst: de band frivilligt sina krafter för att hålla ett uråldrigt tomrum borta. ”Jag ville behålla mitt arbete, mitt hus, mitt liv”, säger han. ”Och varje år blev det svårare att erkänna.”`,
      [
        go('oath', 'Lova varandra att inte döda draken innan ni vet om den går att rädda', 'ed8_oath'),
        go('reward', 'Håll fast vid uppdraget: draken ska dö och belöningen hämtas', 'ed8_reward'),
      ],
      {
        changes: [...enterKeyScene('askhedarna'), clue(CLUE_SILVER), clue(CLUE_VOID), setNpc('alrik', 'FRIENDLY')],
        board: move(ctx, 'askhedarna'),
        rules: [{ pattern: '(lova|löfte|rädda)', next: 'ed8_oath' }],
        customNext: 'ed8_oath',
      },
    );
  },

  ed8_oath: (ctx) =>
    scene(
      'askhedarna',
      `Kartan breds ut och löftet ritas in som en cirkel runt Eldberget. Alla skriver sina namn intill.${when(isAlly(ctx, 'knorv'), ' Knorv trycker dit sin leriga tumme.')}${when(isAlly(ctx, 'brumma'), ' Brummas signatur täcker nästan hela kartans bredd.')}\n\nSent på natten vaknar ni av ett lågt dån. En väldig skugga glider mellan stjärnorna utan en enda låga. Draken flyger över lägret mot berget utan att anfalla – och ett svart fjäll faller ur mörkret och lägger sig framför er eld, fortfarande varmt.`,
      [go('on', 'Gå mot Eldbergets fot i gryningen', 'ed9')],
      { changes: [flag('oath_sworn'), item(ITEM_BLACK_SCALE)] },
    ),

  ed8_reward: () =>
    scene(
      'askhedarna',
      '”Hundra guldkronor är hundra guldkronor”, säger någon, och ingen säger emot. Alrik ser ned i elden utan ett ord.\n\nSent på natten glider en väldig skugga mellan stjärnorna. Draken flyger över lägret utan att anfalla och försvinner mot berget. Ingenting faller ur mörkret.',
      [go('on', 'Gå mot Eldbergets fot i gryningen', 'ed9')],
      { changes: [flag('reward_first'), setNpc('alrik', 'WARY')] },
    ),

  // ------------------------------------------------ 9. Porten i bergets sida
  ed9: (ctx) => {
    const sera = isAlly(ctx, 'sera');
    const silver = knows(ctx, CLUE_SILVER);
    const choices: ChoiceTemplate[] = [
      check(
        'persuade',
        silver ? 'Visa Rovan silverkornen ur askan och övertala honom' : 'Försök övertala Rovan',
        sera ? 'Sera tillsammans med den som pratar' : 'Den mest vältaliga',
        'Övertalning',
        sera && silver ? 'EASY' : sera || silver ? 'NORMAL' : 'HARD',
        'ed9_persuaded',
        'ed9_combat',
      ),
      go('fight', 'Tvinga er förbi vakterna', 'ed9_combat'),
    ];
    if (isAlly(ctx, 'brumma')) choices.push(go('brumma', 'Låt Brumma resa sig bakom er', 'ed9_persuaded'));
    return scene(
      'bergsporten',
      `Vid Eldbergets fot slutar vägen vid en port som liknar en spricka mellan två jättelika tänder. Vakter står under ett baner med sju taggar. Deras befälhavare är kapten Rovan${sera ? ' – Sera känner igen honom, han tränade henne en gång på palatsets gård' : ', en hård man som inte ser ut att lyssna på främlingar'}. ”Ordning betyder mer än gamla rykten”, säger han.`,
      choices,
      {
        changes: [...enterKeyScene('bergsporten'), setNpc('rovan', 'WARY')],
        board: `${move(ctx, 'bergsporten')} Ställ fyra vaktpjäser framför porten.`,
        customNext: 'ed9_combat',
      },
    );
  },

  ed9_persuaded: () =>
    scene(
      'bergsporten',
      'Rovan ser osäker ut. Han ser på er och på berget som mullrar bakom honom. ”Ni får passera”, säger han till slut, ”om ingen av mina män skadas.” När ni går förbi ser han länge efter er.',
      [go('in', 'Gå in genom porten', 'ed9_inside')],
      { changes: [setNpc('rovan', 'FRIENDLY')] },
    ),

  ed9_combat: () =>
    combat(
      'bergsporten',
      'Rovan drar svärdet. ”Ta dem levande!”\n\nVakterna är fyra och väl rustade, men ingen av dem vill egentligen döda någon: en vakt som blir sårad slutar slåss. Kapten Rovan ger sig när hälften av hans män ligger nere.',
      'Ställ fyra vaktpjäser framför porten.',
      { WON: 'ed9_inside', FLED: 'ed9_side', LOST: 'ed9_prison' },
      [setNpc('rovan', 'HOSTILE')],
    ),

  ed9_side: () =>
    scene(
      'bergsporten',
      'Ni drar er tillbaka och klättrar längs bergssidan tills ni hittar ett ventilationsschakt. Det är trångt, hett och luktar svavel – men det leder in.',
      [go('in', 'Kryp in genom schaktet', 'ed9_inside')],
    ),

  ed9_inside: (ctx) => {
    const choices: ChoiceTemplate[] = [];
    if (hasItem(ctx, ITEM_BELL)) choices.push(go('bell', 'Ring portklockan', 'ed9_prisoners'));
    choices.push(
      check('honest', 'Svara ärligt: ni vill stoppa skadan och tala med draken', 'Den som talar för gruppen', 'Övertalning', 'NORMAL', 'ed9_prisoners', 'ed9_guardian'),
      go('fight', 'Anfall väktaren', 'ed9_guardian'),
    );
    return scene(
      'bergsporten',
      `Bakom porten löper slingrande trappor runt ett tomt schakt. Längst ned mullrar maskiner som är mycket större än den i Mörkbro.${when(isFriend(ctx, 'eno'), ' Eno pekar ut tillförselrören: ett av dem går rakt mot huvudstaden.')}\n\nI en kammare med tre stolar av sten väntar en mekanisk väktare, formad som en riddare utan ansikte. ”Ange kronans rätt”, säger den.${when(isFriend(ctx, 'alrik'), ' Alrik håller fram ärret i sin hand, men väktaren svarar att hans gamla myndighet är förverkad.')}`,
      choices,
      { board: 'Ställ en pjäs för den ansiktslösa väktaren i kammaren.', customNext: 'ed9_prisoners' },
    );
  },

  ed9_guardian: () =>
    combat(
      'bergsporten',
      'Väktaren drar ett svärd av mässing och rör sig med ryckiga, exakta steg.\n\nDen har hård rustning och slår hårt, men den är långsam och vänder sig bara mot den som senast anföll den.',
      'Ställ väktarens pjäs mitt i kammaren med de tre stenstolarna.',
      { WON: 'ed9_prisoners', FLED: 'ed9_prisoners', LOST: 'ed9_prison' },
    ),

  ed9_prisoners: (ctx) =>
    scene(
      'bergsporten',
      `Vägen förbi väktaren är fri. Bakom nästa valv finns ett fängelse fullt av bergsarbetare som tvingats bryta silvermärkt sten. ${isAlly(ctx, 'sera') ? 'Sera dyrkar upp låsen' : 'Ni bryter upp låsen'}, och en äldre kvinna, Runa, berättar att hon blev inlåst för att hon varnade för att berget sjöng i fel ton.\n\nHon trycker en rund nyckel av ben i er hand. ”Den öppnar drakens gamla sal – inte brytarnas väg.”`,
      [go('on', 'Gå till den innersta dörren', 'ed10')],
      { changes: [setNpc('runa', 'ALLIED'), item(ITEM_KEY), flag('miners_freed')] },
    ),

  ed9_prison: () =>
    scene(
      'bergsporten',
      'Ni vaknar i en cell djupt inne i berget, bland bergsarbetare som tvingats bryta silvermärkt sten. En äldre kvinna, Runa, minns när gruvgångarna ännu var heliga. Hon försökte varna arbetsledarna för att berget sjöng i fel ton och blev inlåst för det.\n\nRuna visar er en lös sten i väggen och en gammal gång ut. Innan ni går trycker hon en rund nyckel av ben i er hand. ”Den öppnar drakens gamla sal – inte brytarnas väg.”',
      [go('on', 'Kryp ut och leta upp den innersta dörren', 'ed10')],
      { changes: [setNpc('runa', 'FRIENDLY'), item(ITEM_KEY)], board: DAMAGE },
    ),

  // ------------------------------------------------ 10. Drakens tre frågor
  ed10: (ctx) => {
    const oath = hasFlag(ctx, 'oath_sworn');
    return scene(
      'drakensal',
      `Ni vrider bennyckeln i låset och kliver in i ett rum där hela bergets hjärta tycks slå. Längst in ligger Varkhyl, större än byns kyrka, med fjäll mörka som järn och glödande linjer emellan. Draken är omslingrad av kedjor som lyser rött.\n\nVarkhyl lyfter huvudet. ”Har människorna kommit för att dra åt dem mer?”`,
      [
        go('talk', oath ? 'Håll ert löfte: lägg ned vapnen och säg varför ni kommit' : 'Lägg ned vapnen och säg varför ni kommit', 'ed10_q1'),
        go('attack', 'Anfall draken medan den är fjättrad', 'ed10_combat'),
      ],
      {
        changes: [...enterKeyScene('drakensal'), setNpc('varkhyl', 'WARY')],
        board: `${move(ctx, 'drakensal')} Ställ drakens pjäs längst in i salen.`,
        rules: [{ pattern: '(prata|tala|lägg ned|fråga|lyssna)', next: 'ed10_q1' }],
        customNext: 'ed10_q1',
      },
    );
  },

  ed10_q1: (ctx) => {
    const oath = hasFlag(ctx, 'oath_sworn');
    return scene(
      'drakensal',
      `”Vi kom för att besegra dig”, säger ni. ”Nu vill vi veta varför du lider.”\n\nDraken svarar inte genast. Till slut frågar den: ”Om er kung belönar mitt blod – vad är då ert ord värt?”${when(oath, '\n\nNi tänker på löftet ni skrev på kartan.')}`,
      [
        check('answer', 'Svara draken ärligt', 'Den som svarar för gruppen', 'Övertalning', oath ? 'EASY' : 'NORMAL', 'ed10_q2', 'ed10_q2_burn'),
        go('attack', 'Anfall draken medan den är fjättrad', 'ed10_combat'),
      ],
      { customNext: 'ed10_q2' },
    );
  },

  ed10_q2: (ctx) => dragonQuestion2(ctx, 'Varkhyl sluter ögonen, och den första kedjan slutar glöda.'),

  ed10_q2_burn: (ctx) => ({
    ...dragonQuestion2(ctx, 'Orden kommer fel. En av kedjorna flammar upp och hettan slår mot er – men draken väntar ändå på nästa svar.'),
    boardInstruction: 'Alla tar lätt brännskada enligt era regler.',
  }),

  ed10_q3: (ctx) => dragonQuestion3(ctx, 'Den andra kedjan svalnar. Ni förstår att vapnen här är svåra bekännelser, inte svärd.'),

  ed10_q3_burn: (ctx) => ({
    ...dragonQuestion3(ctx, 'Draken fnyser, och en kedja glöder vitt. Ett ögonblick blir luften så het att det svider i lungorna.'),
    boardInstruction: 'Alla tar lätt brännskada enligt era regler.',
  }),

  ed10_gift: () =>
    scene(
      'drakensal',
      `Varkhyl böjer huvudet. Ett gyllene fjäll lossnar från bröstet och faller i era händer – en frivillig gåva. Den sista kedjan förlorar sin hetta, men den går inte av.${MALVERIN_VOICE}`,
      [go('on', 'Ta skydd!', 'ed11')],
      { changes: [setNpc('varkhyl', 'FRIENDLY'), item(ITEM_GOLDEN_SCALE), setNpc('malverin', 'HOSTILE')] },
    ),

  ed10_nogift: () =>
    scene(
      'drakensal',
      `Draken ser länge på er. ”Ett ärligt svar”, säger den, ”men inte ett som läker.” Inget fjäll faller.${MALVERIN_VOICE}`,
      [go('on', 'Ta skydd!', 'ed11')],
      { changes: [setNpc('varkhyl', 'NEUTRAL'), setNpc('malverin', 'HOSTILE')] },
    ),

  ed10_combat: () =>
    combat(
      'drakensal',
      'Draken vrålar så att dammet faller ur taket. Kedjorna håller den nere – men inte elden.\n\nVarkhyl kan inte röra sig från sin plats, men elden når hela salen. Den som står bakom en pelare är i skydd.',
      'Ställ ut pelare i salen och drakens pjäs längst in.',
      { WON: 'ed10_wounded', FLED: 'ed10_fled', LOST: 'ed10_spared' },
      [setNpc('varkhyl', 'HOSTILE')],
    ),

  ed10_wounded: () =>
    scene(
      'drakensal',
      `Draken sjunker ihop med ett djupt, sårat ljud. Kedjorna flammar, och ni förstår för sent att varje sår ni gav den drog åt dem ännu hårdare.${MALVERIN_VOICE}`,
      [go('on', 'Ta skydd!', 'ed11')],
      { changes: [flag('dragon_wounded'), setNpc('varkhyl', 'WARY'), setNpc('malverin', 'HOSTILE')] },
    ),

  ed10_fled: () =>
    scene(
      'drakensal',
      `Ni kastar er bakom en pelare medan eldstormen rasar. När den lägger sig ligger draken utmattad och ser på er utan ett ord.${MALVERIN_VOICE}`,
      [go('on', 'Ta skydd!', 'ed11')],
      { changes: [setNpc('varkhyl', 'WARY'), setNpc('malverin', 'HOSTILE')] },
    ),

  ed10_spared: () =>
    scene(
      'drakensal',
      `Elden slår er till marken – men draken håller tillbaka det sista andetaget. ”Jag har bränt nog”, mumlar den. ”Res er.”${MALVERIN_VOICE}`,
      [go('on', 'Ta skydd!', 'ed11')],
      { changes: [setNpc('varkhyl', 'NEUTRAL'), setNpc('malverin', 'HOSTILE')], board: DAMAGE },
    ),

  // ------------------------------------------------ 11. Den brustna hjärtstenen
  ed11: (ctx) =>
    scene(
      'hjartkammaren',
      `Golvet skälver. Varkhyl drar en kedja över golvet; i dess ände sitter inte längre en järnring utan en pulserande röd kristall. ”Malverin har vänt kraften”, säger draken. ”Han tar från mig det som i tusen år hållit tomrummet borta.”${when(hasFlag(ctx, 'chain_torn'), ' Länken ni slet av på havsbotten har gjort trycket ännu värre.')}\n\nEtt klippblock sjunker ned framför den enda öppna dörren. Flykt är inte längre möjlig. Ni måste göra det ingen planerat: hjälpa den drake ni kom för att besegra.`,
      [go('box', 'Kräv att Alrik öppnar lådan han burit sedan Lindås', 'ed11_plate'), ...heartstoneExit(ctx)],
      { changes: enterKeyScene('hjartkammaren'), board: move(ctx, 'hjartkammaren'), customNext: 'ed11_plate' },
    ),

  ed11_plate: (ctx) =>
    scene(
      'hjartkammaren',
      `I lådan ligger en liten silverplatta, mörk av ålder. På ena sidan sitter kungens förlorade sigill; på den andra står den ursprungliga eden. Alrik har burit den hela vägen men inte vågat visa den – den bär också hans namn som vittne till förfalskningen.${when(isAlly(ctx, 'knorv'), ' ”Tänk om vi slutade vara förvånade när människor skäms”, muttrar Knorv, ”och började fråga vad de tänker göra nu.”')}\n\nEden har ett fjärde villkor, tillagt av människorna: den som bryter eden ska själv ge upp makten att befalla över den. Malverin har byggt ett välde kring just den makten.`,
      heartstoneExit({ ...ctx, state: { ...ctx.state, items: [...ctx.state.items, ITEM_PLATE] } }),
      { changes: [item(ITEM_PLATE), clue(CLUE_FOURTH), setNpc('alrik', 'FRIENDLY')] },
    ),

  ed11_passage: (ctx) =>
    scene(
      'hjartkammaren',
      `Med silverplattan, Okkaras pärlemor och drakens gyllene fjäll öppnas en passage i berget. Varkhyl skänker er en strimma av sin glöd – inte som ett vapen, utan som ett ljus som aldrig ska slockna så länge eden är sann.${brummaStays(ctx)}`,
      [go('run', 'Spring genom passagen mot slottstunneln', 'ed12')],
      { changes: [flag('dragon_glow'), ...(isAlly(ctx, 'brumma') ? [flag('brumma_stayed')] : [])] },
    ),

  ed11_dug: (ctx) =>
    scene(
      'hjartkammaren',
      `Sten för sten bryter ni er igenom rasmassorna. Det tar timmar och händerna blöder, men till slut känner ni sval luft från en tunnel som leder mot huvudstaden.${brummaStays(ctx)}`,
      [go('run', 'Ta tunneln mot huvudstaden', 'ed12')],
      { changes: isAlly(ctx, 'brumma') ? [flag('brumma_stayed')] : [] },
    ),

  ed11_cavein: (ctx) =>
    scene(
      'hjartkammaren',
      `Ett nytt ras dånar ned. Ni tar er ut till slut, men inte oskadda.${brummaStays(ctx)}`,
      [go('run', 'Hälta vidare mot huvudstaden', 'ed12')],
      { changes: isAlly(ctx, 'brumma') ? [flag('brumma_stayed')] : [], board: 'Alla tar skada som vid ett ras, enligt era regler.' },
    ),

  // ------------------------------------------------ 12. Stigen utan återvändo
  ed12: (ctx) => {
    const choices: ChoiceTemplate[] = [];
    if (hasItem(ctx, ITEM_NACRE)) choices.push(go('nacre', 'Lägg Okkaras pärlemor i vattnet och slå rytmen', 'ed12_bridge'));
    choices.push(
      check('rope', 'Kasta ett rep till andra sidan och klättra över', 'Den som kastar repet', 'Smidighet', 'NORMAL', 'ed12_across', 'ed12_swim_fail'),
      check('swim', 'Simma över det svarta vattnet', 'Alla', 'Uthållighet', 'HARD', 'ed12_across', 'ed12_swim_fail'),
    );
    return scene(
      'slottsgangen',
      `Slottsgången löper i en lång spiral genom urberget. Rör med Malverins kraft lyser som flytande koppar, och värmen gör luften tung.${when(isFriend(ctx, 'eno'), ' Eno leder er förbi maskinernas svaga punkter.')}\n\nNi kommer till en underjordisk sjö där bron är bortsprängd. På andra sidan patrullerar soldater i kanslerns färger.`,
      choices,
      { changes: enterKeyScene('slottsgangen'), board: move(ctx, 'slottsgangen'), customNext: 'ed12_swim_fail' },
    );
  },

  ed12_bridge: () =>
    scene(
      'slottsgangen',
      'Länge kommer inget svar. Sedan stiger en rad blanka stenar ur sjön, burna av små bläckfiskar som liknar Okkara i miniatyr. De bär ljusstavar mellan stenarna – en bro av levande stjärnor. Ni går över med hjärtat i halsgropen, och soldaterna på andra sidan vägrar tro sina ögon.',
      [go('on', 'Möt soldaterna', 'ed12_soldiers')],
      { changes: [setNpc('okkara', 'FRIENDLY')] },
    ),

  ed12_across: () =>
    scene(
      'slottsgangen',
      'Ni tar er över, dyblöta men hela. Soldaterna på andra sidan stirrar på er som om ni stigit upp ur en saga.',
      [go('on', 'Möt soldaterna', 'ed12_soldiers')],
    ),

  ed12_swim_fail: () =>
    scene(
      'slottsgangen',
      'Det svarta vattnet är iskallt och strömmen drar. Ni kravlar upp på andra sidan, hostande och mörbultade – rakt framför soldaterna.',
      [go('on', 'Res er och möt soldaterna', 'ed12_soldiers')],
      { board: DAMAGE },
    ),

  ed12_soldiers: (ctx) =>
    scene(
      'slottsgangen',
      'Tre soldater i kanslerns färger står framför er med dragna vapen.',
      [
        check('talk', 'Be dem lägga ned vapnen', isAlly(ctx, 'sera') ? 'Sera tillsammans med den som pratar' : 'Den mest vältaliga', 'Övertalning', isAlly(ctx, 'sera') ? 'EASY' : 'NORMAL', 'ed12_painting', 'ed12_fight'),
        go('fight', 'Anfall innan de hinner larma', 'ed12_fight'),
      ],
      { board: 'Ställ tre soldatpjäser på andra sidan sjön.', customNext: 'ed12_fight' },
    ),

  ed12_fight: () =>
    combat(
      'slottsgangen',
      'Soldaterna drar sina svärd.\n\nDe är tre, och en av dem försöker hela tiden springa iväg för att larma kanslern.',
      'Ställ tre soldatpjäser vid sjöns strand.',
      { WON: 'ed12_painting', FLED: 'ed12_painting', LOST: 'ed12_beaten' },
    ),

  ed12_beaten: () =>
    scene(
      'slottsgangen',
      'Soldaterna lämnar er blödande på stenen och springer för att larma kanslern. Ni reser er långsamt.',
      [go('on', 'Linka vidare uppför gången', 'ed12_painting')],
      { board: DAMAGE },
    ),

  ed12_painting: () =>
    scene(
      'slottsgangen',
      'I korridoren ovanför sjön finns ett gammalt väntrum. En målning visar ett rådslag: en människa, en jätte, ett troll, en bläckfisk och en drake står i en ring. Mitt i cirkeln ligger en krona på marken – ingen bär den när beslutet fattas.\n\nAlrik förklarar att den första överenskommelsen slöts av alla folk tillsammans. Kronorna kom senare, när människorna ville kalla skyddet sitt eget. I samma stund hörs klockor genom berget – inte larmklockor, utan palatsets festklockor. Kanslern har utlyst seger över draken innan någon seger vunnits.',
      [go('on', 'Följ klockorna upp mot Arkenholm', 'ed13')],
      { changes: [clue(CLUE_COUNCIL)] },
    ),

  // ------------------------------------------------ 13. Staden som firade för tidigt
  ed13: (ctx) =>
    scene(
      'arkenholm',
      `Huvudstaden Arkenholm doftar av stekt lök, regnvåta fanor och nybakat bröd. Utropare förkunnar att Varkhyl har fallit för rikskanslerns snille, och affischer visar en drake genomstungen av ett gyllene spjut. Alla detaljer är fel.\n\n${isAlly(ctx, 'sera') ? 'Sera leder er förbi slottets huvudport till ett gammalt sjukhem där hennes vän, läkaren Dalia, arbetar.' : 'I ett gammalt sjukhem nära slottet hittar ni läkaren Dalia.'} Hennes anteckningar visar att palatsets tjänare har börjat glömma namn och platser – Malverins maskin tömmer nu även staden på minnen. Vid midnatt ska kanslern visa upp hjärtstenens eld som ett tecken på kunglig makt, och om maskinen startar fullt kan bergets kraft bryta sig ut genom slottets torn.`,
      [
        go('plan', 'Planera ett offentligt bevis från klocktornet', 'ed13_plan'),
        go('storm', 'Storma slottet direkt', 'ed13_storm'),
      ],
      { changes: [...enterKeyScene('arkenholm'), setNpc('dalia', 'FRIENDLY')], board: move(ctx, 'arkenholm') },
    ),

  ed13_plan: (ctx) =>
    scene(
      'arkenholm',
      `Ni gömmer er i sjukhemmets förråd och arbetar hela kvällen. ${isFriend(ctx, 'eno') ? 'Eno bygger om tre speglar' : 'Ni bygger om tre speglar'} så att källarens maskin kan visas som ljusbilder i klocktornets stora glas. Kartan över energirören kopieras, med stadens bostäder markerade ovanför dem. Dalia fyller läkarväskor och lovar att ta hand om skadade, oavsett vilken uniform de bär. Alrik skriver ned sitt erkännande med egen hand.`,
      [go('wait', 'Vänta in midnatt', 'ed13_knock')],
      { changes: [flag('mirrors_ready'), item(ITEM_CONFESSION)] },
    ),

  ed13_storm: () =>
    scene(
      'arkenholm',
      'Alrik ställer sig i dörren. ”Om ni slår sönder en lögn utan att lämna sanningen bakom den”, säger han, ”är det någon annan som berättar vad som hände.” Ni stannar – men kvällen är redan halvgången, och ni hinner bara förbereda en bråkdel av det ni behöver.',
      [go('wait', 'Vänta in midnatt', 'ed13_knock')],
    ),

  ed13_knock: (ctx) => {
    const helps = isFriend(ctx, 'rovan') || hasFlag(ctx, 'miners_freed');
    if (helps) {
      return scene(
        'arkenholm',
        'Det knackar på förrådsdörren. Utanför står kapten Rovan, han från bergets port. Han säger att han kommit för att gripa er – men lägger sedan sitt svärd på golvet. ”Gruvarbetarna berättade vad som pågår. Om det ni säger är sant måste kungen höra er innan natten tar slut.”',
        [go('follow', 'Följ Rovan genom slottets baksida', 'ed14')],
        { changes: [setNpc('rovan', 'ALLIED')] },
      );
    }
    return scene(
      'arkenholm',
      'Det knackar på förrådsdörren. Utanför står kapten Rovan, han från bergets port, med fyra vakter bakom sig. ”Ni är gripna”, säger han.',
      [
        check('talk', 'Försök få Rovan att lyssna', 'Den som talar för gruppen', 'Övertalning', 'HARD', 'ed13_turned', 'ed13_arrested'),
        check('flee', 'Fly ut genom fönstret och ta er in i slottet själva', 'Alla', 'Smidighet', 'NORMAL', 'ed14', 'ed13_arrested'),
      ],
      { customNext: 'ed13_arrested' },
    );
  },

  ed13_turned: () =>
    scene(
      'arkenholm',
      'Rovan lyssnar med käken hårt sammanbiten. När ni är klara sänker han svärdet. ”Om ni ljuger hänger vi alla”, säger han. ”Följ mig.”',
      [go('follow', 'Följ Rovan genom slottets baksida', 'ed14')],
      { changes: [setNpc('rovan', 'FRIENDLY')] },
    ),

  ed13_arrested: () =>
    scene(
      'arkenholm',
      'Rovan för er i bojor genom slottet – rakt till rådssalen, där kungen ska döma er. Det är inte den entré ni hade tänkt er, men ni är framme.',
      [go('in', 'Kliv in i rådssalen', 'ed14')],
      { changes: [flag('arrested')] },
    ),

  // ------------------------------------------------ 14. Kungens stängda sal
  ed14: (ctx) => {
    const evidence = evidenceList(ctx);
    const difficulty: Difficulty = evidence.length >= 3 ? 'EASY' : evidence.length >= 1 ? 'NORMAL' : 'HARD';
    const label = evidence.length > 0 ? `Lägg fram bevisen: ${joinSwedish(evidence)}` : 'Berätta allt ni vet, utan bevis';
    return scene(
      'radssalen',
      `${hasFlag(ctx, 'arrested') ? 'Ni står i bojor' : 'Ni kliver in'} i rådssalen. Kung Edvard sitter ensam vid ett bord fullt av underskrivna dekret och ser tröttare ut än på mynten. När han får syn på Alrik drar han sig undan. ”Den mannen har ljugit för min far.”\n\n”Ja”, svarar Alrik. ”Och sedan för dig.”`,
      [check('evidence', label, 'Den som talar för gruppen', 'Övertalning', difficulty, 'ed14_listens', 'ed14_doubts')],
      { changes: [...enterKeyScene('radssalen'), setNpc('edvard', 'WARY')], board: move(ctx, 'radssalen'), customNext: 'ed14_doubts' },
    );
  },

  ed14_listens: () =>
    scene(
      'radssalen',
      'Kungen lyssnar längre än ni väntat. Han har sett tre nedbrända gårdar med egna ögon, och ni förnekar inte skadorna. Men när ni berättar om kedjorna, silveraskan och maskinerna minns han plötsligt en sång från barndomen om bergets väktare – en sång hans far förbjöd honom att sjunga.',
      [go('on', 'Fortsätt', 'ed14_malverin')],
      { changes: [setNpc('edvard', 'FRIENDLY'), flag('king_listened')] },
    ),

  ed14_doubts: () =>
    scene(
      'radssalen',
      '”Allt det här kan vara en skicklig förfalskning”, säger kungen. ”Jag har ett rike att skydda.” ”Då måste du också våga se vad som hotar det”, svarar ni. Kungen ser länge på er, ovan vid ett sådant tonfall i sin egen sal.',
      [go('on', 'Fortsätt', 'ed14_malverin')],
    ),

  ed14_malverin: (ctx) =>
    scene(
      'radssalen',
      `Då öppnas dörrarna. Malverin kliver in med vakter och ett leende som aldrig når ögonen. Han kallar er upprorsmakare och tar fram en mörk kristall som får lamporna att slockna. När de tänds igen sitter kungen fast i sin stol, bunden av strimmor av ljus.\n\n”Maskinen är nästan färdig”, säger Malverin. ”Snart härskar jag över djup, berg och eld.”${when(hasFlag(ctx, 'king_listened'), ' ”Stoppa honom!” ropar kungen. ”Jag förstår nu att jag borde ha frågat tidigare.”')}`,
      [
        check('crack', 'Slå en spricka i golvet och fly', 'Den starkaste', 'Styrka', 'NORMAL', 'ed15', 'ed14_caught'),
        go('fight', 'Anfall Malverins vakter', 'ed14_combat'),
      ],
      { changes: [setNpc('malverin', 'HOSTILE')], board: 'Ställ Malverin och fyra vakter vid rådssalens dörrar.', customNext: 'ed14_combat' },
    ),

  ed14_combat: () =>
    combat(
      'radssalen',
      'Malverins vakter drar sina vapen medan kanslern själv drar sig undan bakom tronen.\n\nVakterna är fyra. Kristallens mörker gör alla anfall på håll svåra.',
      'Ställ fyra vaktpjäser mellan er och dörren.',
      { WON: 'ed15', FLED: 'ed15', LOST: 'ed14_caught' },
    ),

  ed14_caught: () =>
    scene(
      'radssalen',
      'Vakterna griper två av er innan ni hinner ut – men i tumultet slingrar ni er loss och flyr genom en sidodörr ut i natten.',
      [go('on', 'Spring mot torget', 'ed15')],
      { board: DAMAGE },
    ),

  // ------------------------------------------------ 15. Midnatt över Arkenholm
  ed15: (ctx) => {
    const tower = check('tower', 'Visa sanningen i klocktornets glas', 'Den som går till tornet', 'Övertalning', hasFlag(ctx, 'mirrors_ready') ? 'EASY' : 'NORMAL', 'ed15_truth', 'ed15_doubt');
    return scene(
      'klocktornet',
      'Utanför slottet slår klockorna tolv. Festfolket står samlat på torget med ljus i händerna, ovetande om glöden som stiger under deras fötter. Malverins maskin börjar vråla som en storm inne i slottet, och röda trådar syns längs murarna.\n\nNi måste dela på er: några till klocktornet för att visa staden sanningen, några ned till källarporten.',
      [tower, go('hatch', 'Öppna nödluckan i källaren för att släppa ut trycket', 'ed15_hatch')],
      { changes: enterKeyScene('klocktornet'), board: 'Dela upp era pjäser: några i Klocktornet, några vid källarporten.', customNext: 'ed15_doubt' },
    );
  },

  ed15_hatch: (ctx) =>
    scene(
      'klocktornet',
      'Ni hittar en nödlucka och vrider upp den – och känner genast trycket vända sig mot torget. Gatstenarna glöder under folkmassan. Ni slår igen luckan i sista stund, skakade av hur nära ni var att skada alla. Mod är också att ändra sig när man har fel.',
      [check('tower', 'Skynda till klocktornet och visa sanningen', 'Den som går till tornet', 'Övertalning', hasFlag(ctx, 'mirrors_ready') ? 'EASY' : 'NORMAL', 'ed15_truth', 'ed15_doubt')],
      { changes: [flag('learned_hatch')], customNext: 'ed15_doubt' },
    ),

  ed15_truth: (ctx) =>
    scene(
      'klocktornet',
      `Speglarna kastar en bild av källarens maskin över torgets stora glasfönster. Festens applåder dör bort. Folk ser hur ledningarna dras mot deras hem och hur kungens sigill är präglat i de svarta metallringarna.${when(isFriend(ctx, 'eno'), ' Eno talar genom tornets ljudrör och erkänner sin egen del i maskinen i Mörkbro. Några buar, men andra börjar fråga vad de kan göra.')} Dalia leder folk bort från de varmaste gatorna.${when(isFriend(ctx, 'rurik'), ' Rurik, som kommit till staden med sina fiskare, öppnar flodportarna så att vattnet kyler murarna.')}${when(hasItem(ctx, ITEM_BELL) || isAlly(ctx, 'knorv'), '\n\nLångt bort svarar en portklocka – en ton genom marken, över taken och upp i luften.')}`,
      [go('on', 'Skynda mot stadsmuren', 'ed16')],
      { changes: [flag('city_knows'), ...(isFriend(ctx, 'rurik') ? [flag('floodgates_open')] : [])] },
    ),

  ed15_doubt: () =>
    scene(
      'klocktornet',
      'Bilderna flimrar och blir otydliga. Några på torget förstår, men många tror att det hela är en del av festen. Ni får skrika er hesa innan de första börjar lämna de varmaste gatorna.',
      [go('on', 'Skynda mot stadsmuren', 'ed16')],
    ),

  // ------------------------------------------------ 16. När jätten lyfte berget
  ed16: (ctx) => {
    const brumma = hasFlag(ctx, 'brumma_stayed') || isAlly(ctx, 'brumma');
    const arrival = brumma
      ? `Brumma har inte övergett er. Hon höll valvet under Eldberget uppe tills de yngre jättarna hann fram, och nu vandrar hon mot staden med tunga steg${isAlly(ctx, 'knorv') ? ' och Knorv på axeln' : ''}. Folk skriker och flyr, men hon sätter sig på knä för att visa att hon inte kommer för att förstöra. ”Jag behöver en plats att lägga handen!” ropar hon. Hon lägger handflatan i gatstenen och tar emot kraften som hotar husgrunderna. Murarna slutar skälva.`
      : 'Under staden stiger trycket. Gatstenarna spricker, husgrunderna skälver – och ingen jätte kommer för att ta emot kraften.';
    return scene(
      'stadsmuren',
      `${arrival}\n\nUnder slottet stiger Malverin upp på en plattform ovanför er med den mörka kristallen i handen. Han kräver att ni lämnar över drakfjället – annars släpper han kraften rakt upp genom staden.`,
      [
        check('talk', 'Prata med kanslern: vem skyddar han riket åt?', 'Den som talar för gruppen', 'Övertalning', brumma ? 'NORMAL' : 'HARD', 'ed16_shaken', 'ed16_wave'),
        check('shoot', 'Skjut kristallen ur hans hand', 'Den bästa skytten', 'Smidighet', 'HARD', 'ed16_shot', 'ed16_wave'),
      ],
      {
        changes: [...enterKeyScene('stadsmuren'), ...(brumma ? [setNpc('brumma', 'ALLIED'), flag('brumma_holds')] : [])],
        board: `${move(ctx, 'stadsmuren')} Ställ Malverins pjäs på en plattform ovanför er.`,
        customNext: 'ed16_wave',
      },
    );
  },

  ed16_shaken: () =>
    scene(
      'stadsmuren',
      '”Du säger att du vill skydda riket”, säger ni. ”Vem skyddar du det åt när alla andra måste lyda dig?” Malverin svarar inte. Hans hand darrar – men han vrider ändå kristallen och flyr ned mot maskinhallen.',
      [go('chase', 'Följ efter honom', 'ed17')],
      { changes: [flag('malverin_shaken')] },
    ),

  ed16_shot: () =>
    scene(
      'stadsmuren',
      'Pilen slår kristallen ur hans grepp. Den studsar över golvet och Malverin kastar sig efter den – men nu är den sprucken. Han flyr ned mot maskinhallen.',
      [go('chase', 'Följ efter honom', 'ed17')],
      { changes: [flag('crystal_cracked')] },
    ),

  ed16_wave: () =>
    scene(
      'stadsmuren',
      'Malverin vrider kristallen, och en våg av mörker rusar genom salen. När ni ser igen är han på väg ned mot maskinhallen.',
      [go('chase', 'Följ efter honom', 'ed17')],
      { board: DAMAGE },
    ),

  // ------------------------------------------------ 17. Bläckfiskens sista pärla
  ed17: (ctx) => {
    const nacre = hasItem(ctx, ITEM_NACRE);
    return scene(
      'maskinhallen',
      `Långt ute vid kusten känner Okkara hur havet drar sig undan, och hon simmar mot flodmynningen${nacre ? '. Pärlemorn i er packning börjar bulta som en andra puls. Ni slår tre slag och en paus – två slag svarar från floden' : ''}.\n\nI maskinhallen har Malverin satt hjärtstenens stulna kärna i en kronformad hållare. Eld rasar in från öster, havets kraft från väster och bergets underifrån. Spärrarna sitter sammankopplade: bryts en i fel ordning brister de andra. Stilla vatten stiger runt kanslerns stövlar.`,
      [
        check('machine', 'Öppna maskinen i rätt ordning medan någon håller Malverin stången', isFriend(ctx, 'eno') ? 'Eno tillsammans med den som är händigast' : 'Den som är händigast', 'Kunskap', isFriend(ctx, 'eno') ? 'NORMAL' : 'HARD', 'ed17_open', 'ed17_combat'),
        go('fight', 'Gå till anfall mot Malverin', 'ed17_combat'),
      ],
      { changes: [...enterKeyScene('maskinhallen'), setNpc('malverin', 'HOSTILE')], board: move(ctx, 'maskinhallen'), customNext: 'ed17_combat' },
    );
  },

  ed17_combat: (ctx) =>
    combat(
      'maskinhallen',
      `Malverin höjer den mörka kristallen. Skuggor lösgör sig från väggarna och kastar sig mot er.\n\nKanslern är svag i närstrid men skyddas av två skuggväktare.${when(hasFlag(ctx, 'crystal_cracked'), ' Kristallen är sprucken: varje gång den används tar Malverin själv skada.')}${when(hasFlag(ctx, 'malverin_shaken'), ' Malverin tvekar – han agerar alltid sist i varje runda.')}${when(isFriend(ctx, 'rovan'), ' Kapten Rovan står vid er sida.')}`,
      'Ställ Malverin vid kronhållaren och två skuggpjäser framför honom.',
      { WON: 'ed17_open', FLED: 'ed17_fled', LOST: 'ed_defeat' },
    ),

  ed17_fled: () =>
    scene(
      'maskinhallen',
      'Ni drar er undan när skuggorna sveper fram. Men vattnet fortsätter att stiga, och det följer inte Malverins befallningar. Det följer rytmen i en överenskommelse han aldrig fick förstå.',
      [go('back', 'Gå tillbaka in när vattnet når kanslern', 'ed17_open')],
    ),

  ed17_open: (ctx) =>
    scene(
      'maskinhallen',
      `Malverin rycker åt sig den sista pärlan, som stigit ur vattnet mot hans vilja. ”Den här är min”, väser han. Men pärlan är ingen ägodel – den är ett minne av allt som räddats genom samarbete. När han försöker tvinga in den i kronhållaren spricker den mörka kristallen, och en vit blixt far genom hallen.\n\nNi slår mot det enda fäste som är säkert. Maskinen öppnas längs sin mittfog, inte som ett sår utan som en dörr, och havets vatten strömmar in och kyler kärnan. ${isFriend(ctx, 'rovan') ? 'Kapten Rovan griper Malverin och tar hans sigill.' : 'Malverin tappar fotfästet, och ni tar hans sigill.'}\n\nÖver er hörs vingslag. Varkhyl har nått staden.`,
      [go('up', 'Skynda upp till slottsbalkongen', 'ed18')],
      { changes: [flag('malverin_caught')] },
    ),

  ed_defeat: (ctx) => ({
    type: 'ENDING',
    keySceneId: 'maskinhallen',
    text: endingText(ctx, 'DEFEAT'),
    choices: [],
    storyChanges: [],
  }),

  // ------------------------------------------------ 18. Draken över slottet
  ed18: (ctx) => {
    const choices: ChoiceTemplate[] = [];
    if (hasItem(ctx, ITEM_BELL)) choices.push(go('bell', 'Ring portklockan så att era ord bär genom stenarna', 'ed18_trust'));
    choices.push(
      hasItem(ctx, ITEM_GOLDEN_SCALE)
        ? check('scale', 'Håll upp det gyllene fjället och ropa att draken hjälpte er', 'Den som ropar', 'Övertalning', hasFlag(ctx, 'city_knows') ? 'EASY' : 'NORMAL', 'ed18_trust', 'ed18_fear')
        : check('shout', 'Ropa till folket att draken inte är fienden', 'Den som ropar', 'Övertalning', hasFlag(ctx, 'city_knows') ? 'NORMAL' : 'HARD', 'ed18_trust', 'ed18_fear'),
    );
    return scene(
      'balkongen',
      `Draken kretsar över Arkenholm. Varje vingslag får torgets fanor att smälla, och folk pekar skräckslaget mot himlen – några mot affischerna där monsterbilden ännu hänger kvar.${when(hasFlag(ctx, 'dragon_wounded'), ' Draken flyger tungt och lågt; såren från Eldberget blöder fortfarande glöd.')}\n\nNi springer uppför slottstrapporna och ut på balkongen.`,
      choices,
      { changes: enterKeyScene('balkongen'), board: move(ctx, 'balkongen'), customNext: 'ed18_fear' },
    );
  },

  ed18_trust: (ctx) =>
    scene(
      'balkongen',
      `Orden bär. Varkhyl landar inte på husen utan på den stora öppna platsen utanför muren.${when(hasFlag(ctx, 'brumma_holds'), ' Brumma lägger sin hand mellan draken och husen, som om hon skyddade båda.')}${when(isFriend(ctx, 'okkara'), ' Okkaras vatten glittrar i floden bakom dem.')} För första gången på generationer är väktarna samlade.`,
      oathChoices(ctx),
      { changes: [flag('city_trusts')] },
    ),

  ed18_fear: (ctx) =>
    scene(
      'balkongen',
      'Folket flyr in i gränderna och stadsvakter riktar armborst mot himlen. Draken landar utanför muren, ensam och misstrodd.',
      oathChoices(ctx),
    ),

  ed18_oath: (ctx) =>
    scene(
      'balkongen',
      `Kung Edvard kliver ut på balkongen. Han tar av sig kronan och lägger den på bordet, precis som i den gamla målningen. ”I dag ber jag inte om lydnad”, säger han. ”Jag ber om en ny överenskommelse.”${when(hasItem(ctx, ITEM_PLATE), ' Alrik läser den ursprungliga eden från silverplattan.')} Folk från torget föreslår vad den nya ska innehålla: skydd för havet och fiskarna, hjälp för dem som skadats av maskinerna, att ingen ska tvingas bryta helig sten och att jättar och troll inte ska jagas för att de ser annorlunda ut.\n\n”En ed kan inte göra människor ofelbara”, säger Varkhyl. ”Men den kan göra deras val synliga för varandra.”\n\nOkkara lyfter vattnet i en glittrande båge, och djupets, stenens och eldens gåvor förs mot hjärtstenens spruckna kärna. Den lysande knuten sluts. Långt borta i Lindås börjar kyrkklockan ringa igen, fast ingen rört vid repet.`,
      [go('on', 'Följ draken med blicken när den stiger mot bergen', 'ed19')],
      { changes: [flag('new_oath'), setNpc('edvard', 'ALLIED'), setNpc('varkhyl', 'FRIENDLY')] },
    ),

  ed18_refuses: () =>
    scene(
      'balkongen',
      'Kungen tvekar för länge. ”Kronan måste kunna skydda riket”, säger han till slut. Hjärtstenen lagas med väktarnas gåvor, men ingen ny ed skrivs. Draken stiger mot bergen, trött och ensam.',
      [go('on', 'Se draken försvinna över bergen', 'ed19')],
      { changes: [flag('no_oath')] },
    ),

  // ------------------------------------------------ 19. Belöningen hos kungen
  ed19: (ctx) => {
    const allies = allyNames(ctx);
    const thanks = allies.length > 0 ? ` Därefter tackar han ${joinSwedish(allies)}.` : '';
    return scene(
      'kungenssal',
      `Nästa morgon kallas ni till kungens stora sal. Affischerna är nedtagna.${when(hasFlag(ctx, 'malverin_caught'), ' Malverin sitter fängslad och ska ställas inför ett öppet rådslag med vittnen från byarna, berget, hamnen och slottet.')} Kungen tackar var och en av er vid namn – ${partyNames(ctx)}.${thanks}\n\nSedan lägger han fram en kista med hundra guldkronor. ”Ni har besegrat hotet”, säger han. ”En belöning är utlovad, och ett kungligt ord ska hållas.”`,
      [
        go('share', 'Dela belöningen med dem som förlorat sina hem', 'ed19_share'),
        go('keep', 'Ta emot belöningen – ni har förtjänat den', 'ed19_keep'),
      ],
      {
        changes: enterKeyScene('kungenssal'),
        board: move(ctx, 'kungenssal'),
        rules: [{ pattern: '(dela|ge bort|skänk)', next: 'ed19_share' }],
        customNext: 'ed19_keep',
      },
    );
  },

  ed19_share: (ctx) =>
    scene(
      'kungenssal',
      `Ni tar bara ett mynt var och ber att resten delas med dem som förlorat sina hem, med gruvarbetarna och med hamnens folk. Kungen nickar och lovar dessutom att betala återuppbyggnaden ur rikets skattkammare.${when(isAlly(ctx, 'knorv'), ' Knorv frågar om den tomma kistan räknas som något ingen annan vill ha – och får den.')}\n\nAlrik ber inte om guld utan om ett öppet arkiv där alla kan läsa dokumenten från den gamla tiden. Kungen ger honom ansvaret – men kräver att också hans egna fel skrivs ned. ”Jag vill inte dölja dem längre”, svarar Alrik.`,
      [go('home', 'Res hem till Lindås', 'ed20')],
      { changes: [flag('shared_reward')] },
    ),

  ed19_keep: () =>
    scene(
      'kungenssal',
      'Kistan är tung och mynten klingar vackert. Ingen kan säga att ni inte förtjänat dem. Men när ni lämnar salen står människor från de nedbrända gårdarna utanför slottsporten, och guldet känns plötsligt tyngre än det borde.',
      [go('home', 'Res hem till Lindås', 'ed20')],
    ),

  // ------------------------------------------------ 20. Den sista eden
  ed20: (ctx) =>
    scene(
      'sistaeden',
      `I Lindås väntar smedjan, städad av grannarna, med en ny hög kol bredvid ässjan.${hasFlag(ctx, 'new_oath') ? ' Kyrkklockan ringer över byn igen.' : ' Kyrkklockan hänger fortfarande tyst.'}\n\nEn kväll kommer en främmande resande till smedjan, utan rustning och utan svärd, med en liten ask silveraska. ”Jag fann detta vid mitt hus”, säger personen. ”Betyder det att draken är tillbaka?” Ni ser att kornen har blandats med vanligt sot från en trasig ugn.`,
      [
        go('teach', 'Visa hur man skiljer spåren åt och erbjud er att laga ugnen', 'ed_end_teach'),
        go('dismiss', 'Skicka iväg den resande – ni har gjort ert', 'ed_end_quiet'),
      ],
      {
        changes: enterKeyScene('sistaeden'),
        board: move(ctx, 'sistaeden'),
        rules: [{ pattern: '(visa|förklara|laga|hjälp)', next: 'ed_end_teach' }],
        customNext: 'ed_end_teach',
      },
    ),

  ed_end_teach: (ctx) => ending(ctx, true),
  ed_end_quiet: (ctx) => ending(ctx, false),
};
