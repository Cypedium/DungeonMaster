import type { Adventure, AdventureConfig, CharacterOption, KeyScene } from '../services/types';

// Second demo adventure, adapted from the story "Drakens sista ed" (📖 Drakens sista ed.md).
// One key scene per chapter: 20 chapters -> 20 key scenes. Content is Swedish because it is player-facing.

export const OATH_ADVENTURE_ID = 'demo-oath';

export const OATH_CONFIG: AdventureConfig = {
  title: 'Drakens sista ed',
  categories: {
    types: ['mystery', 'intrigue'],
    settings: ['village', 'forest', 'mountains', 'lake', 'city', 'castle'],
    moods: ['epic', 'humorous', 'mysterious'],
    creatures: ['dragons', 'giants', 'trolls'],
    npcRoles: ['mentor', 'traitor', 'ally'],
    events: ['betrayal', 'deadline', 'secret_passage'],
    challenges: ['diplomacy', 'riddles', 'moral_choice'],
  },
  requiredTags: ['dragons'],
  excludedTags: [],
  notes: 'Bygger på berättelsen Drakens sista ed: en hållplats per kapitel (20 st).',
  difficulty: 'NORMAL',
  length: 'LONG',
  keySceneCount: 20,
  playerCount: 4,
  ruleNotes: '',
};

function rollInstruction(strength: string, ruleNotes: string): string {
  const rules = ruleNotes.trim() ? ` (${ruleNotes.trim()})` : '';
  return `Slå fram egenskaperna med tärningar enligt era regler${rules}. Lägg ditt högsta värde på ${strength}.`;
}

function characterOptions(ruleNotes: string): CharacterOption[] {
  const option = (id: string, archetype: string, description: string, strengths: [string, string]): CharacterOption => ({
    id,
    archetype,
    description,
    suggestedStrengths: strengths,
    rollInstruction: rollInstruction(strengths[0], ruleNotes),
  });
  return [
    option('smith', 'Smeden', 'Läser spår som andra läser böcker och lagar det som går sönder. Bär en smideshammare vid höften.', ['Styrka', 'Hantverk']),
    option('archer', 'Bågskytten', 'Rädd för höjder och för allt större än en hare – men träffar när det verkligen gäller.', ['Smidighet', 'Uppmärksamhet']),
    option('cartographer', 'Kartmakaren', 'Ser när en karta ljuger och förstår gamla tecken, rytmer och språk.', ['Visdom', 'Kunskap']),
    option('healer', 'Örtläkaren', 'Har en väska full av förband och ett lugn som smittar av sig.', ['Visdom', 'Omsorg']),
    option('minstrel', 'Gycklaren', 'Lockar fram sanningar med sång och skämt, även ur troll och kanslers.', ['Övertalning', 'Karisma']),
    option('climber', 'Klättraren', 'Bergsbo som klättrar där andra vänder och aldrig tappar andan.', ['Smidighet', 'Uthållighet']),
  ];
}

function keyScene(
  order: number,
  id: string,
  name: string,
  boardLocation: string,
  goal: string,
  description: string,
  obstacles: string[],
  secrets: string[],
): KeyScene {
  return { id, order, name, boardLocation, goal, description, obstacles, secrets };
}

const KEY_SCENES: KeyScene[] = [
  keyScene(1, 'lindas', 'Klockan som slutade ringa', 'Lindås', 'Ta emot kungens uppdrag och ge er av.',
    'Byn där kyrkklockan tystnat och svart aska faller från en klar himmel.', [],
    ['Askan luktar salmiak och våt sten, inte eld.', 'Tildas svarta fjäder är en skiva från en drakvinge.']),
  keyScene(2, 'vagtullen', 'Den gamla mannens hemlighet', 'Vägtullen', 'Rädda Jon och ta reda på vad Alrik döljer.',
    'En övergiven vägtull där kungliga skattjägare håller ett barn fånget.', ['Skattjägarna'],
    ['Alrik var skrivare åt kungens far och såg Drakeden.', 'Den grå boken visar tre portar till hjärtstenen.']),
  keyScene(3, 'rodabron', 'Trollet under den röda bron', 'Röda bron', 'Ta er över bron.',
    'En stenbro i den kopparfärgade Röda skogen. Under den bor trollet Knorv.', ['Trollet Knorv'],
    ['Knorv släpper bara förbi den som berättar något sant.', 'Bjällran utan kläpp är en portklocka.']),
  keyScene(4, 'stjarndalen', 'Jätten som samlade stjärnor', 'Stenpasset', 'Vinna jätten Brummas hjälp.',
    'En dal där klipporna liknar sovande ryggar och en jätte målar stjärnor på stenarna.', ['Branta raviner'],
    ['Brumma förankrade en gång hjärtstenen och känner att den spricker.']),
  keyScene(5, 'fagelvik', 'Fyrens släckta öga', 'Fågelvik', 'Få kontakt med havets väktare.',
    'En hamn där fyren står mörk och fiskarna har försvunnit.', ['En kunglig galär med mörka segel'],
    ['Fyrens blå kristall stals av någon med kungligt sigill.', 'Bläckfisken Okkara talar i rytmer.']),
  keyScene(6, 'djupet', 'Bläckfiskens trädgård', 'Djupets trädgård', 'Öppna kedjans lås på havsbotten.',
    'En trädgård av lysande korall mellan två väggar av vatten.', ['Låsmekanismen på stenhjulet'],
    ['Låset kräver gåvor från djupet, berget och elden.', 'Malverin visade kungen förfalskade bevis.']),
  keyScene(7, 'morkbro', 'Marknaden utan skuggor', 'Mörkbro', 'Stoppa maskinen som stjäl stadens ljus.',
    'En stad där ingen har någon skugga och soluret står stilla.', ['Spegelmaskinen'],
    ['Maskinen äter minnen, inte bara ljus.', 'Lärlingen Eno hålls igång av Malverins guld.']),
  keyScene(8, 'askhedarna', 'Ett löfte i askregnet', 'Askhedarna', 'Bestämma vad sällskapet egentligen kämpar för.',
    'Höga hedar där grå aska med silverkorn faller som snö.', [],
    ['Väktarna band frivilligt sina krafter mot ett uråldrigt tomrum.', 'Alrik förseglade själv eden på kungens order.']),
  keyScene(9, 'bergsporten', 'Porten i bergets sida', 'Eldbergets port', 'Ta er in i berget.',
    'En port som en spricka mellan två jättelika tänder, bevakad av kungens soldater.', ['Kapten Rovan och hans vakter', 'Den ansiktslösa väktaren'],
    ['Portklockan får den mekaniska väktaren att knäböja.', 'Runas bennyckel öppnar drakens gamla sal.']),
  keyScene(10, 'drakensal', 'Drakens tre frågor', 'Drakens sal', 'Möta draken – med vapen eller med ord.',
    'Bergets hjärta, där Varkhyl ligger fjättrad i glödande kedjor.', ['Draken Varkhyl'],
    ['Varje ärligt svar svalkar en kedja.', 'Draken kan ge en frivillig gåva: ett gyllene fjäll.']),
  keyScene(11, 'hjartkammaren', 'Den brustna hjärtstenen', 'Hjärtkammaren', 'Överleva när Malverin vänder kraften.',
    'En skälvande sal där hjärtstenen pulserar rött.', ['Raset'],
    ['Alriks låda innehåller silverplattan med den ursprungliga eden.']),
  keyScene(12, 'slottsgangen', 'Stigen utan återvändo', 'Slottsgången', 'Ta er genom berget till huvudstaden.',
    'En spiralgång genom urberget, med en underjordisk sjö och en bortsprängd bro.', ['Den bortsprängda bron', 'Kanslerns patrull'],
    ['Okkaras folk kan bära stenar ur sjön.', 'Målningen visar att eden slöts av alla folk, inte av en kung.']),
  keyScene(13, 'arkenholm', 'Staden som firade för tidigt', 'Arkenholm', 'Förbereda ett offentligt bevis.',
    'Huvudstaden firar en drakseger som aldrig ägt rum.', ['Stadsvakten'],
    ['Malverins maskin tömmer palatstjänarna på minnen.', 'Klocktornets glas kan visa bilder över torget.']),
  keyScene(14, 'radssalen', 'Kungens stängda sal', 'Rådssalen', 'Få kungen att lyssna.',
    'Kung Edvard sitter ensam bland underskrivna dekret.', ['Malverin och hans vakter'],
    ['Kungen minns en förbjuden sång om bergets väktare.']),
  keyScene(15, 'klocktornet', 'Midnatt över Arkenholm', 'Klocktornet', 'Visa staden sanningen innan maskinen startar.',
    'Midnatt: festfolket fyller torget medan maskinen vrålar under slottet.', ['Nödluckan som leder trycket mot torget'], []),
  keyScene(16, 'stadsmuren', 'När jätten lyfte berget', 'Stadsmuren', 'Avlasta trycket och möta Malverin.',
    'Trycket stiger under gatorna och murarna skälver.', ['Malverin med den mörka kristallen'],
    ['Brumma kan ta emot kraften genom gatstenen.']),
  keyScene(17, 'maskinhallen', 'Bläckfiskens sista pärla', 'Maskinhallen', 'Stoppa maskinen och Malverin.',
    'Kugghjul och pulserande rör kring hjärtstenens stulna kärna.', ['Rikskansler Malverin', 'Maskinens spärrar'],
    ['Maskinen måste öppnas i rätt ordning, inte krossas.']),
  keyScene(18, 'balkongen', 'Draken över slottet', 'Slottsbalkongen', 'Få staden att lita på draken och sluta en ny ed.',
    'Draken kretsar över staden medan de tre väktarna samlas.', ['Stadens rädsla'], []),
  keyScene(19, 'kungenssal', 'Belöningen hos kungen', 'Kungens sal', 'Ta emot – eller dela – belöningen.',
    'Kungen utan sina regalier och en kista med hundra guldkronor.', [], []),
  keyScene(20, 'sistaeden', 'Den sista eden', 'Lindås smedja', 'Föra berättelsen till sitt slut.',
    'Tillbaka i Lindås, där allt började.', [], []),
];

export function createOathAdventure(config: AdventureConfig = OATH_CONFIG, id: string = OATH_ADVENTURE_ID): Adventure {
  const now = Date.now();
  return {
    id,
    title: config.title.trim() || OATH_CONFIG.title,
    hook: 'En drake hotar kung Edvards rike, och kungen lovar hundra guldkronor till den som besegrar den. Men vägen dit avslöjar en hemlighet som någon vid hovet vill hålla dold.',
    background:
      'För länge sedan band tre väktare – draken (eld), jätten (sten) och bläckfisken (djup) – frivilligt sina krafter i hjärtstenen under Eldberget, för att hålla ett uråldrigt tomrum borta. Överenskommelsen kallades Drakeden. Den försvann ur arkiven samma år som kung Edvard besteg tronen.',
    conflict:
      'Rikskansler Malverin har förfalskat eden och byggt maskiner som drar i hjärtstenens kedjor för att själv styra elementen. Draken Varkhyl brinner inte av ondska utan av smärta – och att döda den skulle släppa lös elden ändå.',
    introText:
      'I byn Lindås brukade kyrkklockan ringa när solen steg över bergen. I dag förblir den tyst. En skugga sveper över taken fast himlen är klar, och svart aska faller över era stövlar.',
    config: structuredClone(config),
    characterOptions: characterOptions(config.ruleNotes),
    keyScenes: structuredClone(KEY_SCENES),
    npcs: [
      { id: 'alrik', name: 'Gamle Alrik', role: 'Mentor med en skuld', goals: ['Att äntligen säga sanningen'], secrets: ['Förseglade och förfalskade eden på kronans order.', 'Bär silverplattan med den ursprungliga eden.'], initialAttitude: 'NEUTRAL' },
      { id: 'jon', name: 'Pojken Jon', role: 'Fånge', goals: ['Komma hem till sin syster Tilda'], secrets: [], initialAttitude: 'WARY' },
      { id: 'sera', name: 'Sera', role: 'Före detta livgardist', goals: ['Skydda dem som lever under kronan'], secrets: ['Vägrade en gång hjälpa en fånge.'], initialAttitude: 'NEUTRAL' },
      { id: 'knorv', name: 'Trollet Knorv', role: 'Brovakt och samlare', goals: ['Få behålla allt som ingen annan vill ha'], secrets: ['Har räddat barn undan skattjägarna.'], initialAttitude: 'WARY' },
      { id: 'brumma', name: 'Jätten Brumma', role: 'Bergets väktare', goals: ['Skydda de små varelserna i dalen'], secrets: ['Förankrade hjärtstenen med sina händer.'], initialAttitude: 'NEUTRAL' },
      { id: 'rurik', name: 'Hamnmästaren Rurik', role: 'Misstänksam hjälpare', goals: ['Få tillbaka sina fiskare'], secrets: [], initialAttitude: 'WARY' },
      { id: 'okkara', name: 'Okkara, Djupets minne', role: 'Havets väktare', goals: ['Bli fri från järnkrokarna'], secrets: ['Talar i rytmer och bilder.'], initialAttitude: 'WARY' },
      { id: 'eno', name: 'Lärlingen Eno', role: 'Maskinskötare', goals: ['Göra rätt för sig'], secrets: ['Minns inte längre sin mors ansikte.'], initialAttitude: 'WARY' },
      { id: 'rovan', name: 'Kapten Rovan', role: 'Portvakt', goals: ['Upprätthålla ordning'], secrets: ['Tränade Sera i palatsets gård.'], initialAttitude: 'WARY' },
      { id: 'runa', name: 'Gruvarbetaren Runa', role: 'Fånge och nyckelbärare', goals: ['Att berget ska bli heligt igen'], secrets: ['Bär en bennyckel till drakens gamla sal.'], initialAttitude: 'NEUTRAL' },
      { id: 'dalia', name: 'Läkaren Dalia', role: 'Allierad i huvudstaden', goals: ['Hjälpa de minneslösa'], secrets: [], initialAttitude: 'NEUTRAL' },
      { id: 'edvard', name: 'Kung Edvard', role: 'Kung', goals: ['Skydda riket'], secrets: ['Minns en förbjuden sång om bergets väktare.'], initialAttitude: 'WARY' },
      { id: 'malverin', name: 'Rikskansler Malverin', role: 'Antagonist', goals: ['Härska över djup, berg och eld'], secrets: ['Förfalskade bevisen som kungen skrev under.'], initialAttitude: 'NEUTRAL' },
      { id: 'varkhyl', name: 'Draken Varkhyl', role: 'Eldens väktare', goals: ['Bli fri från kedjorna', 'Hålla tomrummet borta'], secrets: ['Kallades förr Väktaren vid Eldberget.'], initialAttitude: 'HOSTILE' },
    ],
    endings: [
      {
        id: 'new_oath',
        kind: 'VICTORY',
        condition: 'Kungen sluter en ny ed inför alla folk och hjärtstenen läks.',
        text: 'Den nya eden håller. Väktarna – eld, sten och djup – är inte längre fjättrade, utan bundna av ett löfte som alla kan läsa. Ni gav er av för att besegra en drake och hämta en belöning. Ni gjorde både och, fast på ett sätt ingen kunnat föreställa sig.',
      },
      {
        id: 'patched',
        kind: 'COMPROMISE',
        condition: 'Malverin stoppas, men ingen ny ed sluts.',
        text: 'Hjärtstenen är lagad och Malverin sitter bakom galler. Men kronan behåller sin ensamrätt, och väktarna drar sig undan i misstro. Riket är räddat – för den här gången.',
      },
      {
        id: 'lost',
        kind: 'DEFEAT',
        condition: 'Gruppen förlorar mot Malverin i maskinhallen.',
        text: 'Mörkret slår er till marken. När ni vaknar är maskinen tyst och Malverin borta – med hjärtstenens kärna. Eldberget glöder rött över riket, och någonstans ropar en drake efter hjälp. Berättelsen är inte slut, men det här kapitlet förlorades.',
      },
    ],
    schemaVersion: 1,
    createdAt: now,
    updatedAt: now,
  };
}
