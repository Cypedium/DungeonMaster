import type { Adventure, AdventureConfig } from '@/core/types';

// "Draken i bergen": the first demo adventure, and the skeleton every scripted generation returns
// (in-browser mock and the server's FakeAiAdapter). Content is Swedish because it is player-facing.

export const DEMO_ADVENTURE_ID = 'demo-dragon';

export const DEFAULT_CONFIG: AdventureConfig = {
  title: 'Draken i bergen',
  categories: {
    types: ['hunt'],
    settings: ['mountains', 'lake'],
    moods: ['epic', 'humorous'],
    creatures: ['dragons', 'giants'],
  },
  requiredTags: ['dragons'],
  excludedTags: [],
  notes: '',
  difficulty: 'NORMAL',
  length: 'MEDIUM',
  keySceneCount: 5,
  playerCount: 4,
  ruleNotes: '',
};

function rollInstruction(strength: string, ruleNotes: string): string {
  const rules = ruleNotes.trim() ? ` (${ruleNotes.trim()})` : '';
  return `Slå fram egenskaperna med tärningar enligt era regler${rules}. Lägg ditt högsta värde på ${strength}.`;
}

export function createDragonAdventure(config: AdventureConfig, id: string = crypto.randomUUID()): Adventure {
  const now = Date.now();
  const rules = config.ruleNotes;

  return {
    id,
    title: config.title.trim() || DEFAULT_CONFIG.title,
    hook: 'En drake har setts uppe i bergen, och kungen har utsett landets bästa krigare att ta död på den.',
    background:
      'Draken Askvinge har bränt tre gårdar i dalen sedan våren. Ingen har vågat sig upp till draknästet sedan Holgers farfar gjorde det för femtio år sedan.',
    conflict:
      'Kungen vill ha drakens huvud. Men det var kungen som en gång stal drakens ägg, och det är därför draken hämnas.',
    introText:
      'Äventyret börjar nere i dalen, där ni alla sätter er i båten och börjar ro. ”Vi tar det med ro”, säger spelledaren … det är en lång väg till draknästet.',
    config: structuredClone(config),
    characterOptions: [
      {
        id: 'knight',
        archetype: 'Riddaren',
        description: 'Kungens trogna svärd, i rustning som skramlar när hen ror.',
        suggestedStrengths: ['Styrka', 'Mod'],
        rollInstruction: rollInstruction('Styrka', rules),
      },
      {
        id: 'archer',
        archetype: 'Bågskytten',
        description: 'Träffar en fluga på hundra stegs avstånd – om det är vindstilla.',
        suggestedStrengths: ['Smidighet', 'Uppmärksamhet'],
        rollInstruction: rollInstruction('Smidighet', rules),
      },
      {
        id: 'wizard',
        archetype: 'Trollkarlen',
        description: 'Kan tända en eld med en blick, men tål inte drakrök.',
        suggestedStrengths: ['Visdom', 'Magi'],
        rollInstruction: rollInstruction('Visdom', rules),
      },
      {
        id: 'thief',
        archetype: 'Tjuven',
        description: 'Har aldrig sett en skatt hen inte velat ha. Drakens guld lockar.',
        suggestedStrengths: ['Smidighet', 'Smyga'],
        rollInstruction: rollInstruction('Smidighet', rules),
      },
      {
        id: 'dwarf',
        archetype: 'Dvärgkrigaren',
        description: 'Hatar båtar, älskar berg. Känner till de gamla gruvorna.',
        suggestedStrengths: ['Styrka', 'Uthållighet'],
        rollInstruction: rollInstruction('Uthållighet', rules),
      },
      {
        id: 'druid',
        archetype: 'Druiden',
        description: 'Pratar med djur, och ibland svarar de.',
        suggestedStrengths: ['Visdom', 'Övertalning'],
        rollInstruction: rollInstruction('Övertalning', rules),
      },
    ],
    keyScenes: [
      {
        id: 'valley',
        order: 1,
        name: 'Dalen',
        boardLocation: 'Dalen',
        goal: 'Ge sig av mot bergen.',
        description: 'En lugn by vid sjön. Båten ligger redo vid bryggan.',
        obstacles: [],
        secrets: ['Fiskaren Holger vet att draken har ett ärr under vänstra vingen.'],
      },
      {
        id: 'lake',
        order: 2,
        name: 'Sjön',
        boardLocation: 'Sjön',
        goal: 'Ta sig förbi jätten.',
        description: 'En stor, kall sjö. Mitt i sjön sitter jätten Grumle på en sten.',
        obstacles: ['Jätten Grumle'],
        secrets: ['Grumle är svag för starka drycker.', 'Svaret på jättens gåta är ”en kam”.'],
      },
      {
        id: 'pass',
        order: 3,
        name: 'Bergspasset',
        boardLocation: 'Passet',
        goal: 'Ta sig upp genom passet.',
        description: 'En smal väg mellan branta klippor.',
        obstacles: ['Stenras vid tredje kurvan'],
        secrets: ['Den som är förvarnad kan gå runt stenraset.'],
      },
      {
        id: 'mine',
        order: 4,
        name: 'Dvärggruvan',
        boardLocation: 'Gruvan',
        goal: 'Hitta vägen till draknästet.',
        description: 'En övergiven dvärggruva vid passets topp.',
        obstacles: [],
        secrets: ['Koboldet Pip känner en hemlig gång rakt in i draknästet.'],
      },
      {
        id: 'nest',
        order: 5,
        name: 'Draknästet',
        boardLocation: 'Draknästet',
        goal: 'Besegra draken – eller hitta en annan lösning.',
        description: 'En krater av svart sten, full av ben och guld.',
        obstacles: ['Draken Askvinge'],
        secrets: ['Draken hämnas för att kungen stal dess ägg.', 'Draken är sårbar under vänstra vingen.'],
      },
    ],
    npcs: [
      {
        id: 'holger',
        name: 'Fiskaren Holger',
        role: 'Vägvisare',
        goals: ['Att draken ska lämna dalen i fred.'],
        secrets: ['Hans farfar sårade draken med en harpun.'],
        initialAttitude: 'FRIENDLY',
      },
      {
        id: 'giant',
        name: 'Jätten Grumle',
        role: 'Hinder',
        goals: ['Att få sällskap', 'Att få något gott att dricka'],
        secrets: ['Är egentligen ensam och snäll.'],
        initialAttitude: 'WARY',
      },
      {
        id: 'pip',
        name: 'Koboldet Pip',
        role: 'Allierad',
        goals: ['Hämnas sin ponny som draken åt.'],
        secrets: ['Känner den hemliga gången in i draknästet.'],
        initialAttitude: 'NEUTRAL',
      },
      {
        id: 'dragon',
        name: 'Draken Askvinge',
        role: 'Antagonist',
        goals: ['Få tillbaka sitt ägg', 'Straffa kungen'],
        secrets: ['Kungen stal dess ägg.'],
        initialAttitude: 'HOSTILE',
      },
    ],
    endings: [
      {
        id: 'victory',
        kind: 'VICTORY',
        condition: 'Gruppen besegrar draken.',
        text: 'Draken faller med ett dån som hörs ända ned i dalen. Kungen håller fest i tre dagar, och era namn sjungs i varje värdshus i landet.',
      },
      {
        id: 'compromise',
        kind: 'COMPROMISE',
        condition: 'Gruppen lovar att återlämna drakens ägg.',
        text: 'Ni hämtar ägget ur kungens skattkammare och ger det tillbaka. Draken flyger bort över bergen för gott. Kungen är sur, men folket i dalen kan äntligen andas ut.',
      },
      {
        id: 'defeat',
        kind: 'DEFEAT',
        condition: 'Gruppen förlorar mot draken eller ger upp.',
        text: 'Draken var för stark. Ni tar er hem, brända och slagna – men berättelsen om er är inte slut än.',
      },
    ],
    schemaVersion: 1,
    createdAt: now,
    updatedAt: now,
  };
}
