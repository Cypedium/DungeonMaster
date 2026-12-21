# MVP: Äventyrsmästaren

**Version:** 2.0 (2026-12-17)  
**Produktkrav:** [PRD](<⬇️ PRD_ Lokal AI-spelledare med äventyrsgenerator.md>)

## Syfte

Bygg en lokal webbapp för **en dator vid spelbordet**. Appen skapar ett fantasyäventyr med lokal AI och är sedan spelledare: den berättar, ger val som i ett soloäventyr och säger när gruppen ska slå tärning eller strida. Tärningar, karaktärsblad, pjäser och strid sköts på det fysiska bordet, och gruppen matar bara in sina beslut och utfall.

Appen äger *berättelsens* tillstånd (var gruppen är, vad den gjort och vet). Den äger inga mekaniska värden.

## Mål och avgränsning

### Ingår

- En enhet och ett aktivt spel (en spelomgång) åt gången. Spelet kan sparas och fortsättas.
- Ett generatorformulär med ingredienser, måste-ingå, exkluderingar, antal spelare (1–6), längd, antal hållplatser (3–40) och regelanteckning.
- AI-generering av äventyrets stomme: premiss, karaktärsförslag, hållplatser, SLP:er, hemligheter och slut.
- Granskning och redigering av stommen, med spoilers dolda som standard.
- Sällskapet: spelarnamn, valt karaktärsförslag eller egen karaktär, och karaktärsnamn.
- En spelvy med scentext, anvisning för brädet, 2–4 val och eget val i fritext.
- Slaginstruktion (vem, förmåga, svårighet) med inmatat utfall: Lyckades eller Misslyckades.
- Strid som spelas fysiskt, med inmatat utfall: Vann, Flydde eller Förlorade.
- Berättelseminne: hållplats, flaggor, ledtrådar, föremål i berättelsen och SLP-relationer.
- Tempostyrning mot nästa hållplats och ett slut.
- Ångra senaste val och generera om aktuell scen.
- Autospar efter varje beslut, och vyn "Berättelsen hittills".
- Läsläge (stor text) och tangentbordsgenvägar.
- Anslutning till lokal Ollama, med tydliga fel.

### Ingår inte i MVP

- Tärningsslag i appen, karaktärsvärden, KP, utrustning och stridsregler.
- Flera enheter, LAN, realtid, konton och flera samtidiga spel.
- Förhandsgenerering av följdscener, talsyntes och utfall per spelare (P1).
- Bilder, kartor, ljud, export och presets.
- Installation och hantering av LLM-modeller från appen.

## Konventioner

- **Språk:** UI-texter och dokumentation skrivs på svenska. Kod, identifierare, API-fält, enumvärden, databastabeller, loggmeddelanden, **kodkommentarer** och commit-meddelanden skrivs på engelska, i både frontend och backend.
- **UI-texter:** Samlas i `frontend/src/i18n/sv.ts` med engelska nycklar (`play.undoButton`).
- **AI-genererat innehåll** (scentext, namn, val) är på svenska. Promptmallar och schemafält är på engelska, med en instruktion om att svara på svenska.
- **Svarsformat:** `{ "success": true, "data": … }` och `{ "success": false, "code": "AI_UNAVAILABLE", "message": "…" }`. `code` översätts till svenska i frontend.
- **Commits:** Conventional Commits.

## Ansvarsfördelning

| Appen | Det fysiska bordet |
|---|---|
| Stomme, karaktärsförslag, scener och val | Bräde, pjäser, kartor |
| Säger *när* och *vad* som ska slås | Tärningar och regler |
| Beskriver motstånd i ord | Striden spelas och avgörs |
| Berättelseminne (flaggor, ledtrådar, relationer) | Karaktärsblad: värden, KP, utrustning |
| Anvisning för brädet ("Ställ båten vid Sjön") | Flytta pjäser |

## Användarscenarier och teknisk koppling

Scenarierna S1–S6 beskrivs i [PRD §10](<⬇️ PRD_ Lokal AI-spelledare med äventyrsgenerator.md>).

| Scenario | Skärmar | API | Kritisk teknik |
|---|---|---|---|
| **S1** Spelkväll med draken | Generator, Generering, Översikt, Sällskapet, Spelvy | `POST /adventures/generate`, `POST /playthroughs`, `PUT …/party`, `POST …/start`, `POST …/decisions` | Stomme, scengenerering, slag och strid, tempo, slut |
| **S2** Förbereda i förväg | Generator, Översikt | `POST /adventures/generate`, `PATCH /adventures/{id}` | Spoilerdöljning, redigerbar stomme |
| **S3** Eget val | Spelvy | `POST …/decisions` (`customText`) | Inmatning behandlas som data, förslag till ändringar i berättelseminnet |
| **S4** Felklick | Spelvy | `POST …/undo` | Händelselogg med ångrade noder |
| **S5** AI:n svarar inte | Spelvy | `POST …/retry` | Beslutet sparas före AI-anropet, `turnState = FAILED` |
| **S6** Fortsättning | Startsida, Spelvy | `GET /playthroughs/current`, `GET …/nodes` | Persistens, "Berättelsen hittills" |

## Teknisk lösning

| Del | Val |
|---|---|
| Frontend | React, TypeScript och Vite som fristående SPA |
| UI | Semantiska, tillgängliga komponenter, responsiv CSS och läsläge |
| Backend | Java och Spring Boot REST API |
| Java-modeller | Lombok där det förbättrar läsbarheten, records för oföränderliga DTO:er |
| Persistens | SQLite lokalt, med Spring Data JPA och schemamigreringar |
| AI | Adapter mot lokal Ollama-instans, utbytbar via gränssnitt |
| Asynkrona AI-jobb | `202 Accepted` + polling (en klient, så ingen realtidskanal behövs) |
| Test | Frontend-komponent- och flödestester, Spring Boot-tester och `FakeAiAdapter` |

**Körning:** Spring Boot binder till `127.0.0.1:8080` och serverar den byggda SPA:n. I utveckling kör Vite på `:5173` och proxar `/api`. Muterande anrop kräver att `Origin` och `Host` matchar appens egen adress, som skydd mot att andra webbplatser i samma webbläsare anropar localhost. Inga konton behövs, eftersom bara den egna datorn når appen.

### Arkitekturdiagram

```mermaid
flowchart LR
    subgraph BORD["Spelbordet"]
        G["Gruppen<br/>bräde · tärningar · karaktärsblad"]
    end
    subgraph DATOR["Datorn vid bordet"]
        UI["Webbläsare<br/>React-SPA"]
        subgraph SB["Spring Boot 127.0.0.1:8080"]
            SEC["Origin/Host-kontroll"]
            REST["REST-kontroller /api"]
            ADV["AdventureService<br/>generering · redigering"]
            PLAY["PlaythroughService<br/>scener · beslut · ångra"]
            STORY["StoryStateService<br/>berättelseminne · vitlista"]
            PACE["PacingPolicy<br/>hållplatser · tempo"]
            AIQ["AiJobRunner<br/>ett anrop åt gången"]
            AIA["AiAdapter<br/>OllamaAdapter / FakeAiAdapter"]
        end
        DB[("SQLite")]
        OLL["Ollama<br/>localhost:11434"]
    end

    G <-->|"läser upp · klickar"| UI
    UI -->|"REST + polling"| SEC --> REST
    REST --> ADV
    REST --> PLAY
    PLAY --> STORY
    PLAY --> PACE
    ADV --> AIQ
    PLAY --> AIQ
    AIQ --> AIA --> OLL
    ADV --> DB
    PLAY --> DB
    STORY --> DB
```

### Backend-moduler (paket per domän)

| Paket | Ansvar |
|---|---|
| `adventure` | AdventureConfig, genereringsjobb, stommen (hållplatser, karaktärsförslag, SLP:er, slut), redigering |
| `playthrough` | Spelomgång, sällskap, scennoder, beslut, ångra, generera om, retry |
| `story` | Berättelseminne och validering av föreslagna ändringar mot vitlista |
| `pacing` | Beräknar nästa hållplats, återstående mellanscener och när ett slut ska nås |
| `ai` | `AiAdapter`, `OllamaAdapter`, promptmallar, JSON-schemavalidering, `AiJobRunner` |
| `common` | Felhantering (`@RestControllerAdvice`), svarsformat, Origin/Host-filter |

### Frontend-struktur

| Mapp | Innehåll |
|---|---|
| `pages/` | `Home`, `Generator`, `Generation`, `AdventureOverview`, `Party`, `Play`, `StorySoFar`, `Settings` |
| `components/` | Ingrediensval, scenkort, vallista, slagpanel, stridspanel, spoilerblock, laddningsindikator |
| `hooks/` | `usePolling` (jobb- och scenstatus), `useKeyboardChoices` (1–4, Enter) |
| `context/` | `SettingsContext` (textstorlek, läsläge) |
| `services/` | Typade API-anrop och DTO-typer |
| `mocks/` | Mock-API med inbyggt drakäventyr för fas 1 |
| `i18n/` | `sv.ts` |

## Äventyrsmotorn

### Hybridmodell

- **Stommen** skapas i förväg och kan redigeras. Den innehåller premiss, karaktärsförslag, 3–40 hållplatser (användaren väljer antal), SLP:er, hemligheter och 2–3 slut. Stora stommar genereras i omgångar om högst 8 hållplatser åt gången.
- **Scener** skapas live. Varje scen genereras utifrån stommen, sällskapet, berättelseminnet, de senaste scenerna och gruppens beslut.
- **Tempo:** `PacingPolicy` ger AI:n nästa hållplats och antalet tillåtna mellanscener. Längdvalet föreslår ett antal hållplatser och styr tempot (preliminärt: kort 3 hållplatser / ≤1 mellanscen, medel 5 / ≤2, lång 8 / ≤3). Antalet hållplatser kan sedan ändras fritt mellan 3 och 40. När gränsen är nådd *måste* nästa scen vara hållplatsen.

### Scentyper och beslut

| Scentyp | Visas | Möjliga beslut |
|---|---|---|
| `SCENE` | Text, anvisning för brädet, 2–4 val, Eget val | `choiceId` eller `customText`. Ett val med `check` kräver därefter `checkResult` |
| `COMBAT` | Motståndet beskrivet i ord: styrkor och svagheter | `combatResult`: `WON` / `FLED` / `LOST` |
| `ENDING` | Sluttext | Inga. Spelomgången blir `FINISHED` |

Exempel på scen, så som AI:n returnerar den efter validering:

```json
{
  "type": "SCENE",
  "keySceneId": "lake",
  "text": "Väl ute på sjön sitter en jätte på en sten. Vill ni prata med jätten eller paddla förbi den?",
  "boardInstruction": "Ställ båten vid Sjön.",
  "choices": [
    { "id": "talk", "label": "Prata med jätten" },
    {
      "id": "paddle",
      "label": "Paddla förbi",
      "check": { "who": "Den som ror", "ability": "Styrka", "difficulty": "NORMAL" }
    }
  ],
  "allowCustom": true,
  "storyChanges": [
    { "op": "ADD_VISITED", "keySceneId": "lake" }
  ]
}
```

Tillåtna `storyChanges` (vitlista): `ADD_FLAG`, `REMOVE_FLAG`, `ADD_CLUE`, `ADD_ITEM`, `REMOVE_ITEM`, `SET_NPC_ATTITUDE`, `ADD_VISITED`, `ADVANCE_KEY_SCENE`. Värden som inte finns i stommen, eller som inte följer schemat, avvisas.

### Spelomgångens tillstånd

`status`: `SETUP` → `ACTIVE` → `FINISHED` (eller `ABANDONED`). Endast en spelomgång får ha `SETUP` eller `ACTIVE` åt gången.

`turnState` under `ACTIVE`:

```mermaid
stateDiagram-v2
    [*] --> GENERATING: start (introduktion)
    GENERATING --> AWAITING_DECISION: scen klar
    GENERATING --> FAILED: AI-fel / ogiltigt svar
    FAILED --> GENERATING: försök igen
    AWAITING_DECISION --> AWAITING_CHECK: valet kräver slag
    AWAITING_CHECK --> GENERATING: Lyckades / Misslyckades
    AWAITING_DECISION --> GENERATING: val / eget val / stridsutfall
    AWAITING_DECISION --> GENERATING: generera om scenen
    AWAITING_DECISION --> AWAITING_DECISION: ångra (föregående scen)
    AWAITING_CHECK --> AWAITING_DECISION: ångra
    GENERATING --> [*]: slutscen → FINISHED
```

### Sekvens: ett beslut med slag

```mermaid
sequenceDiagram
    autonumber
    actor G as Gruppen vid bordet
    participant UI as SPA (spelvy)
    participant API as REST API
    participant PS as PlaythroughService
    participant AI as AiAdapter (via AiJobRunner)
    participant LLM as Ollama
    participant DB as SQLite

    G->>UI: väljer "Paddla förbi"
    UI->>API: POST /decisions {choiceId: "paddle"} + Idempotency-Key
    API->>PS: recordDecision()
    PS->>DB: spara beslut, turnState = AWAITING_CHECK
    API-->>UI: 200 (slaginstruktion)
    UI-->>G: "Den som ror slår för Styrka (Normal)"
    G->>G: slår fysiska tärningar
    G->>UI: "Misslyckades"
    UI->>API: POST /decisions {checkResult: "FAILURE"} + Idempotency-Key
    PS->>DB: spara utfall, turnState = GENERATING
    API-->>UI: 202 Accepted
    PS->>AI: nextScene(stomme, sällskap, minne, senaste scener, beslut)
    AI->>LLM: strukturerat anrop (JSON-schema)
    LLM-->>AI: scen-JSON
    AI-->>PS: validerad scen
    PS->>DB: spara scen + storyChanges, turnState = AWAITING_DECISION
    loop varje sekund tills scenen är klar
        UI->>API: GET /playthroughs/{id}
    end
    API-->>UI: ny scen
    UI-->>G: läs upp texten och visa val
```

### Ångra, generera om och retry

- Scener och beslut lagras som en linjär logg (`StoryNode`, `Decision`). **Ångra** markerar senaste beslutet och den scen det ledde till som `undone`, och återställer berättelseminnet genom att spela upp ändringarna från loggen igen. Inget raderas.
- **Generera om** markerar aktuell scen som `undone` och skapar en ny scen från samma beslut. Det är bara tillåtet innan något beslut gjorts i scenen.
- **Retry** efter `FAILED` använder det redan sparade beslutet.
- Alla muterande anrop kräver `Idempotency-Key`, så att ett dubbelklick ger ett enda beslut.

### AI-integration

- `AiAdapter` har metoderna `generateAdventure(config)` och `nextScene(context)`. `OllamaAdapter` används i drift och `FakeAiAdapter` (deterministiska scener ur testäventyret) i tester och frontend-utveckling.
- Ollamas `format` används med JSON-schema. Backend validerar ändå mot schema och domänregler: 2–4 val, ett slag har `who`, `ability` och `difficulty`, inga siffervärden för KP eller skada, och giltig `keySceneId`.
- Vid ogiltigt svar görs ett reparationsförsök, därefter blir det `FAILED`.
- `AiJobRunner` kör ett anrop åt gången.
- **Kontextbudget:** relevant del av stommen (nuvarande och nästa hållplats, berörda SLP:er och hemligheter), sällskapet, berättelseminnet, sammanfattning av tidigare hållplatser, de 3–5 senaste scenerna och beslutet.
- **Regelanteckningen** skickas med så att slaginstruktionen formuleras som gruppen spelar.
- Eget val läggs in som citerad data, aldrig som instruktion.
- **Preliminära tidsgränser:** stomme 5 min, scen 90 s. Justeras efter prototyp.

## Skärmar

1. **Startsida:** Fortsätt spel, Nytt äventyr, Sparade äventyr, Inställningar.
2. **Äventyrsgenerator:** Ingredienser, måste-ingå, exkluderingar, antal spelare, längd, antal hållplatser (3–40), regelanteckning och sammanfattning.
3. **Generering:** Status, avbryt och felåterhämtning.
4. **Äventyrsöversikt:** Redigerbar stomme med spoilers dolda som standard. Därifrån startas en spelomgång.
5. **Sällskapet:** 1–6 rader med spelarnamn, karaktärsval och karaktärsnamn, plus instruktioner för att slå fram värden.
6. **Spelvy:** Scentext, anvisning för brädet, val med genvägar 1–4, Eget val, slagpanel, stridspanel, Ångra, Generera om, Berättelsen hittills och läsläge.
7. **Berättelsen hittills:** Alla scener och beslut i ordning, utan ångrade grenar.
8. **Inställningar:** Modell, AI-adress, tidsgränser och textstorlek.

Alla laddnings-, tom-, validerings- och fellägen utformas i frontend innan backend kopplas in.

## Arbetsordning

### Fas 1: SPA mot mock

- Skapa React/TypeScript/Vite-appen, navigering och `i18n/sv.ts`.
- Implementera alla skärmar mot ett mock-API med ett inbyggt drakäventyr (stomme och förskrivna scener).
- Lägg in läsläge, tangentbordsgenvägar och fellägen.
- Spela drakäventyret från början till slut utan backend.

### Fas 2: Backend-grund

- Skapa en Spring Boot-applikation med felformat, Origin/Host-filter, SQLite och migreringar.
- Implementera entiteter och REST-kontrakt med `FakeAiAdapter`.
- Byt mocken mot backend och behåll samma API-kontrakt.

### Fas 3: Generator

- Bygg `OllamaAdapter`, schemat för stommen, validering, ingredienskontroll och genereringsjobb.
- Bygg redigering av stommen och spoilerdöljning.

### Fas 4: Spelledaren

- Bygg scengenerering, val, eget val, slag och strid.
- Bygg berättelseminne med vitlista och `PacingPolicy` med slut.
- Bygg ångra, generera om, retry och idempotens.

### Fas 5: Stabilisering

- Speltesta minst ett helt äventyr vid ett fysiskt bord. Mät väntetid per scen och besluta om förhandsgenerering.
- Trimma prompter och testa fel- och omstartsfall.
- Dokumentera i README: installation, Ollama, modellrekommendation och vanliga fel.

## API-kontrakt

JSON över `/api`, med engelska fältnamn. Spelvyns DTO:er saknar hemliga fält. Hemligheter och slut finns bara i äventyrets redigerings-DTO.

| Metod och sökväg | Syfte |
|---|---|
| `GET /api/health` | Backendstatus och AI-anslutningsstatus |
| `GET /api/ai/models` | Modeller som den lokala AI-tjänsten erbjuder |
| `POST /api/adventures/generate` | Validera config och starta genereringsjobb. Svarar `202` + `jobId` |
| `GET /api/generation-jobs/{jobId}` | Status, fel eller `adventureId` |
| `GET /api/adventures` | Lista sparade äventyr |
| `GET /api/adventures/{id}` | Stomme för översikt och redigering (inklusive spoilers, som döljs i UI) |
| `PATCH /api/adventures/{id}` | Spara redigeringar |
| `POST /api/playthroughs` | Skapa spelomgång (`adventureId`). Svarar `409 PLAYTHROUGH_ACTIVE` om en annan är aktiv |
| `GET /api/playthroughs/current` | Aktiv spelomgång, eller `404` |
| `PUT /api/playthroughs/{id}/party` | Ange sällskapet (1–6) i `SETUP` |
| `POST /api/playthroughs/{id}/start` | `SETUP` → `ACTIVE` och generera introduktionen. Svarar `202` |
| `GET /api/playthroughs/{id}` | Status, `turnState`, aktuell scen, sällskap och synligt berättelseminne |
| `POST /api/playthroughs/{id}/decisions` | `choiceId` \| `customText` \| `checkResult` \| `combatResult`. Kräver `Idempotency-Key`. Svarar `200` (slag krävs) eller `202` (scen genereras) |
| `POST /api/playthroughs/{id}/undo` | Ångra senaste beslut |
| `POST /api/playthroughs/{id}/regenerate` | Generera om aktuell scen (innan beslut). Svarar `202` |
| `POST /api/playthroughs/{id}/retry` | Försök igen efter `FAILED`. Svarar `202` |
| `GET /api/playthroughs/{id}/nodes` | Berättelsen hittills (utan ångrade grenar) |
| `POST /api/playthroughs/{id}/abandon` | Avbryt spelomgången så att en ny kan startas |

**Exempel, beslut:**

```http
POST /api/playthroughs/5f2c…/decisions
Idempotency-Key: 1b7e…
Content-Type: application/json

{ "nodeId": "a91d…", "customText": "Vi erbjuder jätten vår matsäck." }
```

**Exempel, spelvyns status:**

```json
{
  "success": true,
  "data": {
    "status": "ACTIVE",
    "turnState": "AWAITING_CHECK",
    "currentNode": { "id": "a91d…", "type": "SCENE", "text": "…", "boardInstruction": "Ställ båten vid Sjön." },
    "pendingCheck": { "who": "Den som ror", "ability": "Styrka", "difficulty": "NORMAL", "instruction": "Slå T20 under Styrka." },
    "party": [ { "playerName": "Lisa", "characterName": "Sir Ebba", "archetype": "Riddaren" } ],
    "keyScene": { "current": "Sjön", "index": 2, "total": 5 }
  }
}
```

## Datamodell

| Entitet | Fält (första version) |
|---|---|
| **AdventureConfig** | id, title, categories (JSON), requiredTags, excludedTags, notes, difficulty, length, keySceneCount (3–40), playerCount (1–6), ruleNotes, createdAt |
| **Adventure** | id, configId, title, hook, background, conflict, introText, status, schemaVersion, createdAt, updatedAt |
| **CharacterOption** | id, adventureId, archetype, description, suggestedStrengths, rollInstruction |
| **KeyScene** | id, adventureId, order, name, boardLocation, goal, description, obstacles (JSON), secrets (JSON), nextKeySceneIds (JSON) |
| **Npc** | id, adventureId, name, role, goals, secrets, initialAttitude |
| **Ending** | id, adventureId, kind (`VICTORY`/`COMPROMISE`/`DEFEAT`), condition, text |
| **Playthrough** | id, adventureId, status, turnState, currentNodeId?, currentKeySceneId, scenesSinceKeyScene, storyState (JSON, härlett), failureReason?, version, createdAt, updatedAt |
| **PartyMember** | id, playthroughId, seat (1–6), playerName, characterOptionId?, customArchetype?, characterName |
| **StoryNode** | id, playthroughId, sequence, type (`SCENE`/`COMBAT`/`ENDING`), keySceneId?, text, boardInstruction?, choices (JSON), storyChanges (JSON), undone, createdAt |
| **Decision** | id, nodeId, choiceId?, customText?, checkResult? (`SUCCESS`/`FAILURE`), combatResult? (`WON`/`FLED`/`LOST`), idempotencyKey, undone, createdAt |
| **GenerationJob** | id, adventureConfigId, status, error?, createdAt |

**Constraints:**
- `PartyMember` är unik på `(playthroughId, seat)`.
- `StoryNode` är unik på `(playthroughId, sequence)`.
- `Decision.idempotencyKey` är unik.
- Högst en `Playthrough` med status `SETUP`/`ACTIVE` kontrolleras i tjänsten, inom samma transaktion.
- `storyState` är en cache som alltid kan återskapas från ej ångrade `storyChanges`.

```mermaid
erDiagram
    ADVENTURE_CONFIG ||--o{ GENERATION_JOB : startar
    ADVENTURE_CONFIG ||--o| ADVENTURE : ger
    ADVENTURE ||--|{ CHARACTER_OPTION : föreslår
    ADVENTURE ||--|{ KEY_SCENE : har
    ADVENTURE ||--o{ NPC : har
    ADVENTURE ||--|{ ENDING : har
    ADVENTURE ||--o{ PLAYTHROUGH : "spelas som"
    PLAYTHROUGH ||--|{ PARTY_MEMBER : "1–6"
    CHARACTER_OPTION |o--o{ PARTY_MEMBER : väljs
    PLAYTHROUGH ||--o{ STORY_NODE : loggar
    KEY_SCENE |o--o{ STORY_NODE : utspelar
    STORY_NODE ||--o| DECISION : besvaras

    PLAYTHROUGH {
        uuid id PK
        uuid adventure_id FK
        string status
        string turn_state
        uuid current_node_id
        uuid current_key_scene_id FK
        int scenes_since_key_scene
        json story_state
        int version
    }
    STORY_NODE {
        uuid id PK
        uuid playthrough_id FK
        int sequence
        string type
        uuid key_scene_id FK
        text text
        json choices
        json story_changes
        boolean undone
    }
    DECISION {
        uuid id PK
        uuid node_id FK
        string choice_id
        text custom_text
        string check_result
        string combat_result
        string idempotency_key UK
        boolean undone
    }
```

LLM-utdata får aldrig skriva direkt till berättelseminnet utan validering mot vitlistan.

## Acceptanskriterier

- Ett äventyr kan skapas, granskas, startas och spelas till ett slut utan att lämna SPA:n.
- "Måste ingå" finns i stommen och "får inte ingå" saknas. En konflikt ger ett fel i stället för att tyst ignoreras.
- Stommen har minst lika många karaktärsförslag som spelare, exakt det valda antalet hållplatser (3–40) och 2–3 slut.
- Varje scen har 2–4 val och eget val. Ett val med slag visar vem, förmåga och svårighet.
- Lyckades och Misslyckades, respektive Vann, Flydde och Förlorade, ger olika fortsättningar.
- Ingen AI-text innehåller siffervärden för KP, skada eller färdigheter, vilket kontrolleras i valideringen.
- En flagga från ett tidigare beslut finns kvar efter omstart och påverkar en senare scen.
- Ångra återställer exakt föregående scen och berättelseminne. Ett dubbelklick ger ett enda beslut.
- En avstängd AI-tjänst ger begriplig återkoppling, och sparade beslut finns kvar.
- Spelvyn och spelvyns API visar inga hemligheter eller slut i förväg.
- Appen går inte att nå från andra datorer, och anrop med främmande `Origin` avvisas.
- Spelvyn fungerar med tangentbord och i läsläge på laptop och TV.

## Definition of Done

- Frontend-flödet fungerar först mot mock och därefter mot Spring Boot.
- Acceptanskriterierna täcks av automatiserade tester där det går, inklusive validering av AI-utdata, ångra, idempotens och omstart.
- Backendtester kräver ingen installerad modell (`FakeAiAdapter`).
- Minst ett komplett äventyr har spelats vid ett fysiskt bord.
- README beskriver installation, Ollama, modellrekommendation och vanliga fel.

## Öppna tekniska val

- Fastställ Java-version och aktuell Spring Boot-version när projektet initieras.
- SQLite-dialekt för Hibernate (t.ex. `hibernate-community-dialects`) och migreringsverktyg (t.ex. Flyway). *Nya beroenden kräver godkännande.*
- Välj bibliotek för JSON Schema-validering.
- Bestäm exakt lokal SQLite-filplats.
- Kalibrera tidsgränser, kontextbudget och tempotabellen efter prototyp.
- Avgör efter speltest om förhandsgenerering (P1) behövs redan i MVP.
