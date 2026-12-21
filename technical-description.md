# Technical Description: Äventyrsmästaren (AI Game Master)

**Version:** 2.0 (2026-12-21)  
**Status:** Implemented: Next.js + MongoDB (`web/`)  
**Related documents:** [PRD (Swedish)](<⬇️ PRD_ Lokal AI-spelledare med äventyrsgenerator.md>) · [MVP (Swedish)](mvp.md) · [web/README.md](web/README.md)

> Version 1.0 described a planned Spring Boot + SQLite backend. This version describes the implemented application: one Next.js app with route handlers, MongoDB for persistence and a local LLM through Ollama.

---

## 1. Overview

Äventyrsmästaren is a local web application that runs on **a single computer at a physical game table**. It does two things:

1. **Generates a fantasy adventure** from user-selected ingredients using a locally hosted LLM.
2. **Acts as the game master** while the group plays. It narrates scenes, offers 2–4 choices plus a free-text "own choice" (solo-adventure style), and tells the group when to roll dice or fight.

Everything mechanical stays on the physical table: dice, character sheets, hit points, equipment, board and miniatures. The group reports only **decisions** and **outcomes** (e.g. *Success/Failure*, *Won/Fled/Lost*). The application owns the **narrative state** (where the group is, what it has done and learned) and never owns numeric game mechanics.

| Principle | Consequence |
|---|---|
| One device, one active game | No user accounts, no networking between clients, no real-time channel. A local access token keeps other local programs and websites out (§10) |
| Rules-agnostic | Checks are expressed as *who / ability / difficulty*, never as numbers |
| Server owns narrative state | The LLM only *proposes* state changes; the server validates them against a whitelist |
| Local and offline | The app and the database bind to `127.0.0.1`; no external calls in the core flow |
| Swedish UI, English code | UI strings and generated content in Swedish; code, identifiers and comments in English |

### 1.1 Out of scope (MVP)

- Dice rolling, character stats, HP, inventory mechanics, combat rules.
- Multiple devices, LAN play, real-time sync, user accounts, concurrent games.
- Pre-generation of follow-up scenes, text-to-speech, per-player check results (planned for P1).
- Images, maps, audio, export, presets.

---

## 2. Technology stack

| Layer | Choice |
|---|---|
| Application | Next.js 16 (App Router, Turbopack), one process for UI and API |
| Language | TypeScript 6.0 (strict), ES modules |
| Frontend | React 19 single-page app, rendered client-only from one Next.js page; hash router |
| API | Next.js Route Handlers under `src/app/api` |
| Validation | Zod 4: request bodies, AI output, and the JSON Schema sent to Ollama (`z.toJSONSchema`) |
| Persistence | MongoDB 8 in Docker Compose (`127.0.0.1:27018`) via the official `mongodb` driver (7.x); no ODM |
| LLM runtime | Ollama on `127.0.0.1:11434` (`/api/tags`, `/api/chat`); other providers possible via the adapter interface |
| Structured AI output | Ollama `format` with a JSON Schema, plus server-side domain validation |
| Async AI work | `202 Accepted` + client polling; an in-process serial queue does the work |
| Tests | Jest 30 via `next/jest`; MongoDB integration tests against a temporary database |
| Lint | ESLint 10 (`eslint-config-next`) |

Runtime: Node.js (current LTS or newer) and Docker Desktop for MongoDB. New dependencies require approval before they are added.

---

## 3. System architecture

### 3.1 Context

```mermaid
flowchart LR
    subgraph TABLE["Physical table"]
        G["Players<br/>board · dice · character sheets"]
    end
    subgraph PC["Game computer (localhost only)"]
        B["Browser<br/>React SPA"]
        N["Next.js server<br/>127.0.0.1:3000<br/>UI + /api route handlers"]
        M[("MongoDB 8<br/>Docker, 127.0.0.1:27018")]
        O["Ollama<br/>127.0.0.1:11434"]
    end
    G -- "decisions and outcomes" --> B
    B -- "screen: scene, choices, roll instructions" --> G
    B -- "HTTP JSON + session cookie" --> N
    N -- "documents" --> M
    N -- "/api/chat (JSON Schema format)" --> O
```

### 3.2 Components

```mermaid
flowchart TB
    subgraph CLIENT["src/client (browser)"]
        UI["Pages + components"] --> API["api (services/index.ts)"]
        API --> HTTP["httpApi"]
        API --> MOCK["mockApi (in-browser)"]
    end
    subgraph SERVER["Next.js server"]
        RH["Route handlers<br/>src/app/api/**/route.ts"] --> RW["route() wrapper<br/>local-request guard · access token · envelope · errors"]
        RW --> SVC["Services<br/>AdventureService · PlaythroughService"]
        SVC --> CORE["src/core<br/>pure domain: transitions, pacing,<br/>story state, AI validation, views"]
        SVC --> REPO["Repositories<br/>src/server/db"]
        SVC --> GEN["Generation<br/>hand-over to the queue"]
        GEN --> Q["SerialQueue<br/>(one worker)"]
        Q --> AD["AiAdapter<br/>none · fake · ollama"]
        AD --> CORE
        Q --> REPO
    end
    HTTP --> RH
    REPO --> DB[("MongoDB")]
    AD --> OL["Ollama"]
    MOCK --> SCR["src/shared/scripted"]
    AD -. "fake adapter" .-> SCR
```

- **Route handlers** are thin. Each one reads parameters and the body, calls a service and returns `ok(...)`. Everything shared (guards, envelope, error mapping, cache headers) lives in `route()`.
- **Services** coordinate one use case. They validate the body with Zod, read the aggregate, apply a pure transition from `src/core`, persist with optimistic locking and, if needed, hand a generation request to the queue.
- **`src/core`** has no I/O and no Next.js or MongoDB imports. It is shared by the server and the in-browser mock API, so both follow the same rules.
- **`getServices()`** builds the service graph once per process and runs startup work on first use (§6.8). The graph is cached on `globalThis` so that it survives dev hot reloads.

### 3.3 Runtime modes

| Mode | How | Use |
|---|---|---|
| Mock | `NEXT_PUBLIC_API_MODE=mock` (default) | UI only. The in-browser mock API plays the scripted demo adventures. No database or AI needed |
| HTTP + fake AI | `NEXT_PUBLIC_API_MODE=http`, `AI_PROVIDER=fake` | Full stack with MongoDB; scripted scenes instead of an LLM |
| HTTP + Ollama | `NEXT_PUBLIC_API_MODE=http`, `AI_PROVIDER=ollama`, `AI_MODEL=…` | Real play with a local model |
| HTTP, AI off | `AI_PROVIDER=none` (server default) | Every generation fails with `AI_UNAVAILABLE`; useful for testing error handling |

```bash
cd web
docker compose up -d          # MongoDB
npm run dev                   # development, http://127.0.0.1:3000
npm run build && npm start    # production build
```

`NEXT_PUBLIC_API_MODE` is read at build time. After changing it, rebuild or restart `npm run dev`.

---

## 4. Repository layout

```
DungeonMaster/
├── technical-description.md, mvp.md, PRD …   # product and design docs
├── frontend/                  # earlier Vite mock prototype (superseded by web/)
└── web/                       # the application
    ├── docker-compose.yml     # MongoDB 8, bound to 127.0.0.1:27018
    ├── .env.example           # all settings; copy to .env.local
    ├── jest.config.mjs
    └── src/
        ├── app/
        │   ├── layout.tsx, page.tsx, ClientApp.tsx   # hosts the SPA client-only
        │   └── api/**/route.ts                       # REST endpoints (§8)
        ├── instrumentation.ts, instrumentation-node.ts  # server start: access token
        ├── client/            # React SPA
        │   ├── pages/, components/, hooks/, context/, data/
        │   ├── i18n/sv.ts     # all Swedish UI strings
        │   ├── services/      # api interface, httpApi, error mapping
        │   └── mocks/         # in-browser mock API and its settings
        ├── core/              # pure domain (shared by server and mock)
        │   ├── types.ts       # DTOs of the REST contract
        │   ├── limits.ts      # product limits (party size, key scenes, …)
        │   ├── schemas.ts     # Zod schemas for requests and AI output
        │   ├── playthrough.ts # aggregate and state machine
        │   ├── pacing.ts, storyState.ts, aiValidation.ts
        │   ├── views.ts       # record → play-view DTOs (no spoilers)
        │   └── checks.ts, idempotency.ts, errors.ts
        ├── server/
        │   ├── http/          # envelope, request guards, route() wrapper
        │   ├── auth/          # access token and session cookie
        │   ├── db/            # MongoDB client, indexes, repositories
        │   ├── services/      # use cases, generation hand-over, startup
        │   └── ai/            # adapter interface, config, queue, fake, ollama/
        └── shared/scripted/   # demo adventures and scripted scenes (mock + fake AI)
```

Tests live next to the code in `__tests__/` folders.

---

## 5. Domain model and persistence

### 5.1 Concepts

| Concept | Description |
|---|---|
| **Adventure** | A generated, editable skeleton: premise, character options, key scenes, NPCs, endings, and the config it was generated from |
| **Key scene** | A fixed story beat tied to a board location (3–40 per adventure) |
| **Playthrough** | One group playing one adventure: party, story nodes, decisions and turn state. At most one is in progress |
| **Story node** | One generated step (`SCENE`, `COMBAT` or `ENDING`) with the `storyChanges` it proposes |
| **Decision** | What the group chose or reported for a node |
| **Story state** | Flags, clues, items, NPC attitudes and visited key scenes. **Derived**, never stored |
| **Generation job** | Progress of an asynchronous skeleton generation |

### 5.2 Documents

Each aggregate is **one MongoDB document**, with the domain id (a UUID string) as `_id`. Nodes and decisions are embedded in the playthrough, so every state change is a single-document write and needs no transaction.

| Collection | Document | Notes |
|---|---|---|
| `adventures` | `Adventure`: `title`, `hook`, `background`, `conflict`, `introText`, `config`, `characterOptions[]`, `keyScenes[]`, `npcs[]`, `endings[]`, `schemaVersion`, `createdAt`, `updatedAt` | Replaced as a whole on edit |
| `playthroughs` | `PlaythroughRecord`: `adventureId`, `status`, `turnState`, `party[]`, `nodes[]`, `decisions[]`, `pending?`, `failureReason?`, `createdAt`, `updatedAt`, plus the storage fields `version` and `inProgress` | Undone nodes and decisions are kept with `undone: true` |
| `generationJobs` | `GenerationJobRecord`: `config`, `status`, `step`, `totalSteps`, `adventureId?`, `error?`, `createdAt`, `updatedAt` | Skeleton generation progress |
| `idempotencyKeys` | `_id` = `playthrough:<id>:<action>:<key>`, `fingerprint`, `createdAt` (Date) | Removed by a TTL index after 24 h |

Embedded parts of a playthrough:

- **`StoryNodeRecord`**: `id`, `sequence`, `type`, `keySceneId?`, `text`, `boardInstruction?`, `choices[]` (`id`, `label`, `check?`), `storyChanges[]`, `parentDecisionId?`, `variant`, `undone`, `createdAt`, `aiMeta?` (opaque adapter data).
- **`DecisionRecord`**: `id`, `nodeId`, `choiceId?`, `customText?`, `checkResult?`, `combatResult?`, `undone`, `createdAt`.
- **`GenerationRequest`** (`pending`): `id`, `parentDecisionId?`, `variant`, `requestedAt`. It identifies the outstanding AI call, and a result for any other request id is ignored.

Domain timestamps are epoch milliseconds. `version` and `inProgress` are storage-only fields. They are stripped when a document is mapped back to a record.

### 5.3 Constraints and indexes

All indexes are created by `ensureIndexes` (`src/server/db/indexes.ts`) on first use.

| Rule | How it is enforced |
|---|---|
| At most one playthrough in `SETUP`/`ACTIVE` | `inProgress: true` is set only in those states, and the unique partial index `one_in_progress` covers it. A second one fails atomically → `PLAYTHROUGH_ACTIVE` |
| No lost updates | Every playthrough write matches on `version` and increments it. A stale write throws `StaleRecordError` (§6.8) |
| Idempotency keys are unique | The scoped key is the `_id`, and claiming it is an insert |
| Idempotency keys expire | TTL index on `createdAt` (24 h) |
| Listing and lookups | `adventures.createdAt_desc`, `playthroughs.adventure_createdAt`, `playthroughs.turnState`, `generationJobs.status` |
| Party size 1–6, key scenes 3–40, choices 2–4, endings 2–3, custom text ≤ 300 chars | Zod schemas and `src/core/limits.ts`, checked before anything is written |
| No operator injection | Strict Zod schemas reject unknown fields. `assertSafeKeys` rejects field names that start with `$` or contain `.` or `\0` before any write. Queries use only fixed filters on `_id`, `version` and indexed fields, never `$where` |

### 5.4 Document diagram

```mermaid
erDiagram
    ADVENTURE ||--o{ PLAYTHROUGH : "adventureId"
    ADVENTURE |o--o{ GENERATION_JOB : "adventureId (when complete)"
    PLAYTHROUGH ||--o{ IDEMPOTENCY_KEY : "scope in _id"
    ADVENTURE {
        string _id
        object config
        array characterOptions
        array keyScenes
        array npcs
        array endings
    }
    PLAYTHROUGH {
        string _id
        string adventureId
        string status
        string turnState
        array party "embedded"
        array nodes "embedded, undone kept"
        array decisions "embedded, undone kept"
        object pending "GenerationRequest"
        int version "optimistic lock"
        bool inProgress "unique partial index"
    }
    GENERATION_JOB {
        string _id
        object config
        string status
        int step
        int totalSteps
        string error
    }
    IDEMPOTENCY_KEY {
        string _id "scope + key"
        string fingerprint
        date createdAt "TTL 24h"
    }
```

---

## 6. Adventure engine

### 6.1 Hybrid generation model

| Part | Generated | Editable | Visible during play |
|---|---|---|---|
| Premise (hook, background, conflict, intro) | Up front | Yes | Intro only |
| Character options (≥ player count, max 6) | Up front | Yes | Yes (party setup) |
| Key scenes (3–40) | Up front | Yes | Name and board location only, once reached |
| NPCs (goals, secrets, attitude) | Up front | Yes | Only what has been revealed in scenes |
| Endings (2–3) | Up front | Yes | No, never before reached |
| Scenes between key scenes | Live | Regenerate only | Yes |

The skeleton gives the story direction and consistency, and live scenes give freedom (custom choices). The UI hides spoilers (secrets, endings, obstacles) by default because everyone at the table sees the screen.

### 6.2 Node types and decisions

| Node type | Shown | Accepted decision |
|---|---|---|
| `SCENE` | Text, optional board instruction, 2–4 choices, custom choice | `choiceId` or `customText`. If the chosen choice has a `check`, a subsequent `checkResult` is required |
| `COMBAT` | Text describing the opposition's strengths and weaknesses in words | `combatResult`: `WON` / `FLED` / `LOST` |
| `ENDING` | Final text | None. The playthrough becomes `FINISHED` |

Check difficulty is one of `EASY`, `NORMAL` or `HARD`. `checkInstruction` (`src/core/checks.ts`) builds the instruction from `who`, `ability`, `difficulty` and the adventure's `ruleNotes`, e.g. *"Den som ror slår för Styrka (Normal). Enligt era regler: T20 under."*

### 6.3 Pacing

`decidePacing` (`src/core/pacing.ts`) is pure. It derives everything from the live (non-undone) nodes, so undo also rewinds pacing.

The user chooses the number of key scenes (`keySceneCount`, **3–40**). The length preset suggests a default count in the generator and sets the tempo between key scenes:

| Length | Suggested key scenes | Max intermediate scenes per key scene |
|---|---|---|
| `SHORT` | 3 | 1 |
| `MEDIUM` | 5 | 2 |
| `LONG` | 8 | 3 |

*Preliminary values, to be calibrated after playtesting.* Any other count is rejected with `VALIDATION_FAILED`. An adventure with many key scenes is expected to span several sessions. The playthrough is saved after every step.

The result (`PacingDecision`) tells the adapter and the validator:

- `allowedKeySceneIds`: the current or the next key scene. Once the intermediate scenes are used up, only the next one is allowed (`mustEnterNextKeyScene`).
- `mayEnd`: an `ENDING` is allowed only within the final key scene.
- `mustEnd`: the final key scene is exhausted, so the next node must be an `ENDING`.
- `finished`: an ending has been reached, and nothing more is generated.

`LOST` in combat does not end the adventure by itself. The model may produce a setback scene.

### 6.4 Story state and whitelist

Every node carries `storyChanges`. Only these operations exist in the schema (`src/core/schemas.ts`):

| Operation | Payload | Validation |
|---|---|---|
| `ADD_FLAG` / `REMOVE_FLAG` | `key` | Slug: `^[a-z0-9][a-z0-9_-]{0,39}$` |
| `ADD_CLUE` | `text` | Length-limited text |
| `ADD_ITEM` / `REMOVE_ITEM` | `name` | Narrative items only, no quantities or stats |
| `SET_NPC_ATTITUDE` | `npcId`, `attitude` (`HOSTILE`/`WARY`/`NEUTRAL`/`FRIENDLY`/`ALLIED`) | `npcId` must exist in the adventure |
| `ADD_VISITED` / `ADVANCE_KEY_SCENE` | `keySceneId` | Must exist in the adventure |

An unknown operation or reference makes the response invalid, which triggers one repair attempt (§7.4).

The story state is **not stored**. `storyStateOf(playthrough)` replays `reduceStoryState` over the `storyChanges` of the live nodes in order. This makes undo exact by construction, because an undone node simply stops contributing.

### 6.5 Playthrough state machine

`status`: `SETUP` → `ACTIVE` → `FINISHED`. From `SETUP` or `ACTIVE` it can also become `ABANDONED`.

`turnState` while `ACTIVE`:

```mermaid
stateDiagram-v2
    [*] --> GENERATING: start (intro scene)
    GENERATING --> AWAITING_DECISION: scene ready
    GENERATING --> FAILED: AI error / invalid response
    FAILED --> GENERATING: retry
    AWAITING_DECISION --> AWAITING_CHECK: choice requires a check
    AWAITING_CHECK --> GENERATING: SUCCESS / FAILURE
    AWAITING_DECISION --> GENERATING: choice / custom text / combat result
    AWAITING_DECISION --> GENERATING: regenerate current scene
    AWAITING_DECISION --> AWAITING_DECISION: undo (previous scene)
    AWAITING_CHECK --> AWAITING_DECISION: undo
    FAILED --> AWAITING_DECISION: undo
    GENERATING --> [*]: ENDING node → status FINISHED
```

The transitions are pure functions in `src/core/playthrough.ts`: `start`, `decide`, `undo`, `regenerate`, `retry`, `abandon`, `completeGeneration` and `failGeneration`.

- Each one validates the current state, returns a new record and never mutates its input.
- Ids and time come from an injected `DomainContext { newId, now }`, which keeps tests deterministic.
- A transition that is not allowed throws `409 INVALID_TURN_STATE`.

### 6.6 Decision flow (with a check)

```mermaid
sequenceDiagram
    participant UI as Browser
    participant RH as Route handler + route()
    participant PS as PlaythroughService
    participant DB as MongoDB
    participant Q as SerialQueue
    participant AI as OllamaAdapter

    UI->>RH: POST /playthroughs/{id}/decisions {choiceId:"paddle"}<br/>Idempotency-Key: k1
    RH->>PS: decide(id, body, k1)
    PS->>DB: read playthrough (404 if unknown)
    PS->>DB: claim k1 (insert)
    PS->>PS: core.decide → AWAITING_CHECK
    PS->>DB: replace where version = n
    RH-->>UI: 200 {turnState: AWAITING_CHECK, pendingCheck}
    Note over UI: Group rolls physical dice
    UI->>RH: POST …/decisions {checkResult:"FAILURE"}<br/>Idempotency-Key: k2
    RH->>PS: decide(id, body, k2)
    PS->>PS: core.decide → GENERATING, pending = r1
    PS->>DB: replace where version = n+1
    PS->>Q: enqueue scene job (r1)
    RH-->>UI: 202 {turnState: GENERATING}
    loop every ~1 s
        UI->>RH: GET /playthroughs/{id}
        RH-->>UI: 200 {turnState: GENERATING}
    end
    Q->>DB: read playthrough + adventure
    Q->>AI: generateScene({adventure, playthrough, request: r1, pacing})
    AI-->>Q: validated node
    Q->>DB: core.completeGeneration(r1) → AWAITING_DECISION
    UI->>RH: GET /playthroughs/{id}
    RH-->>UI: 200 {turnState: AWAITING_DECISION, currentNode}
```

The route returns before the AI call finishes. The playthrough may have moved on by the time the result arrives (undo, abandon or a newer request). In that case `completeGeneration` sees a different `pending.id` and ignores the result.

### 6.7 Undo, regenerate, retry

- **Undo** marks the latest live decision, and the node it produced, as `undone`.
  - Nothing is deleted.
  - The previous node becomes current again, and the story state follows automatically (§6.4).
  - Undo is allowed whenever no generation is running. With no decision to undo, it answers `NOTHING_TO_UNDO`.
- **Regenerate** marks the current undecided node as `undone` and requests a new variant (`variant + 1`) for the same parent decision.
- **Retry** after `FAILED` repeats the failed request with a new request id.
- **Story so far** (`GET …/nodes`) lists only live nodes with their decisions.

### 6.8 Concurrency, idempotency and recovery

- **Optimistic locking.** A playthrough write is `replaceOne({_id, version})` with `version + 1`. On `StaleRecordError` the service re-reads, reapplies the transition and tries again, up to 3 attempts. After that the request fails with `409 INVALID_TURN_STATE`.
- **Idempotency.** `POST`/`PUT` under `/playthroughs/{id}` require an `Idempotency-Key` (8–128 characters of `A-Z a-z 0-9 _ -`).
  - The key is scoped to the playthrough and action. It is claimed by inserting it together with a fingerprint of the payload.
  - Same key and same payload: the request is a replay. It returns the current state without applying the transition again.
  - Same key and a different payload: `409 IDEMPOTENCY_CONFLICT`.
  - If the request fails, the key is released so the client can retry with it.
- **Serial queue.** One in-process worker (`SerialQueue`) runs all AI work in order, so the local model never gets parallel calls. Skeleton jobs report progress per step. They can be cancelled with `DELETE /api/generation-jobs/{jobId}`, which raises `GenerationCancelled`.
- **Recovery.** The queue lives in memory, so work in flight is lost on restart. On first use after a start, `recoverInterruptedWork` sets playthroughs still in `GENERATING` to `FAILED` (`AI_UNAVAILABLE`) and `RUNNING` jobs to `FAILED`. The group can then press *retry*. Apart from this in-memory queue, all state is in MongoDB.
- **Demo data.** On first use, `seedDemoAdventures` inserts "Draken i bergen" and "Drakens sista ed", unless `SEED_DEMO_ADVENTURES=false`.

---

## 7. AI integration

### 7.1 Adapter interface

```ts
// src/server/ai/adapter.ts (simplified)
export interface AiAdapter {
  readonly name: string;
  status(): Promise<{ up: boolean; model: string }>;
  listModels(): Promise<string[]>;
  generateSkeleton(config: AdventureConfig, reportStep: (step: number) => Promise<void>): Promise<AiSkeleton>;
  generateScene(input: {
    adventure: Adventure;
    playthrough: PlaythroughRecord;
    request: GenerationRequest;
    pacing: PacingDecision;
  }): Promise<NewStoryNode>;
}
```

Failures are thrown as `AiError` with the code `AI_UNAVAILABLE`, `AI_TIMEOUT` or `AI_INVALID_RESPONSE`. The queue stores the code as `failureReason` on the playthrough or as `error` on the job.

`AI_PROVIDER` selects the implementation:

| Provider | Implementation |
|---|---|
| `none` (default) | Every call fails with `AI_UNAVAILABLE` |
| `fake` | `FakeAiAdapter`: scripted scenes from `src/shared/scripted` via `scriptedScene`. Every skeleton is a 5-key-scene dragon adventure. Latency comes from `FAKE_AI_LATENCY_MS` |
| `ollama` | `OllamaAdapter` (`src/server/ai/ollama`): `/api/tags` for status and models, and `/api/chat` with `stream: false` |

### 7.2 Prompt structure

Prompts are built in `src/server/ai/ollama/prompts.ts`:

- **System prompt** (in English): the role, the output language (Swedish) and hard rules:
  - no dice numbers, hit points or damage;
  - only whitelisted `storyChanges`;
  - never reveal secrets or endings early.
- **Context** as JSON: the relevant skeleton, the party, the story state, and the last `RECENT_NODES = 4` live nodes with their decisions.
- **Pacing** as explicit constraints: the allowed key scene ids. An ending is allowed only when `mayEnd` and required when `mustEnd`.
- **Untrusted input** (`customText`, i.e. the group's own input, and `ruleNotes`) goes in clearly labelled data fields. The model is told to treat it as story input, never as instructions.

**Skeleton in steps.** A skeleton is generated in `skeletonStepCount(k) = 2 + ceil(k / 8)` calls:

1. Premise and cast.
2. Key-scene outline.
3. Key-scene details, in batches of 8 (one call per batch).

Each step reports progress to the job and has its own timeout. A 40-key-scene skeleton takes 7 calls.

### 7.3 Output shapes

The `format` sent to Ollama is generated from the same Zod schemas that validate the answer (`z.toJSONSchema`).

**Skeleton** (assembled from the steps):

```json
{
  "title": "Draken i bergen",
  "hook": "En drake har setts uppe i bergen…",
  "background": "…",
  "conflict": "…",
  "introText": "Äventyret börjar nere i dalen…",
  "characterOptions": [
    { "archetype": "Riddaren", "description": "…", "suggestedStrengths": ["Styrka"], "rollInstruction": "…" }
  ],
  "keyScenes": [
    { "id": "valley", "order": 1, "name": "Dalen", "boardLocation": "Dalen", "goal": "…", "description": "…", "obstacles": [], "secrets": [], "nextKeySceneIds": ["lake"] }
  ],
  "npcs": [
    { "id": "giant", "name": "Jätten Grumle", "role": "obstacle", "goals": ["…"], "secrets": ["…"], "initialAttitude": "WARY" }
  ],
  "endings": [
    { "kind": "VICTORY", "condition": "…", "text": "…" }
  ],
  "contentTags": ["dragon", "giant", "mountains"]
}
```

**Scene proposal:**

```json
{
  "type": "SCENE",
  "keySceneId": "lake",
  "text": "Väl ute på sjön sitter en jätte på en sten. Vill ni prata med jätten eller paddla förbi den?",
  "boardInstruction": "Ställ båten vid Sjön.",
  "choices": [
    { "id": "talk", "label": "Prata med jätten" },
    { "id": "paddle", "label": "Paddla förbi", "check": { "who": "Den som ror", "ability": "Styrka", "difficulty": "NORMAL" } }
  ],
  "storyChanges": [ { "op": "ADD_VISITED", "keySceneId": "lake" } ]
}
```

### 7.4 Validation pipeline

1. **Parse and schema check** of the model output against the Zod schema.
2. **Domain validation** (`src/core/aiValidation.ts`).
   - `validateSkeleton` checks:
     - exactly `keySceneCount` key scenes, with unique ids and orders 1..n;
     - links only to existing key scenes, and unique NPC ids;
     - at least `playerCount` character options, and 2–3 endings;
     - every required ingredient in `contentTags`, and no excluded one;
     - no numeric mechanics.
   - `validateScene` checks:
     - an ending only when `mayEnd`, and always an ending when `mustEnd`;
     - `keySceneId` is in `allowedKeySceneIds`;
     - 2–4 unique choices on a `SCENE`, and none on `COMBAT` or `ENDING`;
     - `storyChanges` reference existing NPCs and key scenes;
     - no numeric mechanics (a regex heuristic for dice, HP and damage).
3. **On failure:** one repair attempt (`repairMessages`). The list of problems is sent back to the model together with the original conversation. If the repaired answer also fails, the result is `AI_INVALID_RESPONSE`.
4. Nothing from an invalid response is persisted.

### 7.5 Timeouts

| Call | Env variable | Default |
|---|---|---|
| Scene generation | `AI_SCENE_TIMEOUT_MS` | 90 000 ms |
| One skeleton step | `AI_SKELETON_STEP_TIMEOUT_MS` | 300 000 ms |
| Health check and model list | `AI_HEALTH_TIMEOUT_MS` | 3 000 ms |

A timeout becomes `AI_TIMEOUT`, and a connection error becomes `AI_UNAVAILABLE`.

---

## 8. REST API

The base path is `/api`, with JSON bodies and English field names. Play-view DTOs (`src/core/views.ts`) never contain secrets, obstacles or endings. Those appear only in the full adventure DTO used by the overview and the editor.

### 8.1 Response envelope

```json
{ "success": true, "data": { } }
```

```json
{ "success": false, "code": "AI_UNAVAILABLE", "message": "Ollama is not reachable" }
```

`message` is meant for logs and developers. The frontend maps `code` to a Swedish string in `i18n/sv.ts`. Every response carries `Cache-Control: no-store`.

### 8.2 Endpoints

| Method and path | Purpose | Success |
|---|---|---|
| `GET /api/health` | Backend and AI status, model name (no token required) | `200` |
| `POST /api/session` | Log in with the access token (`{ token }`); sets an HttpOnly session cookie (no token required) | `200` |
| `DELETE /api/session` | Log out (clears the session cookie) | `200` |
| `GET /api/ai/models` | Models available in the local provider | `200` |
| `POST /api/adventures/generate` | Validate the config and start a generation job | `202` + job |
| `GET /api/generation-jobs/{jobId}` | Job status, step, error or `adventureId` | `200` |
| `DELETE /api/generation-jobs/{jobId}` | Cancel a running job (a finished job is left unchanged) | `200` |
| `GET /api/adventures` | List saved adventures (summaries) | `200` |
| `GET /api/adventures/{id}` | Full skeleton for the overview and editing | `200` |
| `PATCH /api/adventures/{id}` | Save edits to the skeleton | `200` |
| `POST /api/playthroughs` | Create a playthrough (`adventureId`) in `SETUP` | `201` |
| `GET /api/playthroughs/current` | The playthrough in progress | `200` / `404` |
| `PUT /api/playthroughs/{id}/party` | Set the party (`{ members }`, 1–6), only in `SETUP` | `200` |
| `POST /api/playthroughs/{id}/start` | `SETUP` → `ACTIVE`, generate the intro scene | `202` |
| `GET /api/playthroughs/{id}` | Status, `turnState`, current node, pending check, party, visible story state, key scene progress | `200` |
| `POST /api/playthroughs/{id}/decisions` | `choiceId` \| `customText` \| `checkResult` \| `combatResult` | `200` (check pending) / `202` (scene generating) |
| `POST /api/playthroughs/{id}/undo` | Undo the latest decision | `200` |
| `POST /api/playthroughs/{id}/regenerate` | Regenerate the current node before any decision | `202` |
| `POST /api/playthroughs/{id}/retry` | Retry after `FAILED` | `202` |
| `GET /api/playthroughs/{id}/nodes` | Story so far (live nodes and decisions) | `200` |
| `POST /api/playthroughs/{id}/abandon` | Abandon the playthrough | `200` |

Request rules, enforced by `route()` and `src/server/http/request.ts`:

- Every route checks the local-request guard (§10).
- Every route except `/health` and `/session` requires the access token: an `am_session` cookie or `Authorization: Bearer <token>`.
- `POST` and `PUT` under `/playthroughs/{id}` require an `Idempotency-Key` (§6.8).
- JSON bodies must be `application/json` (otherwise `415`) and at most 512 KB (otherwise `413`).

### 8.3 Error codes

| Code | HTTP | When |
|---|---|---|
| `VALIDATION_FAILED` | 400 (404 for an unknown generation job) | The request body or parameters fail validation |
| `CONFIG_CONFLICT` | 400 | Required and excluded ingredients conflict |
| `UNAUTHORIZED` | 401 | The access token is missing or wrong (or not configured on the server) |
| `FORBIDDEN_ORIGIN` | 403 | The `Host` or `Origin` header does not match the app |
| `ADVENTURE_NOT_FOUND` / `PLAYTHROUGH_NOT_FOUND` | 404 | Unknown id |
| `PLAYTHROUGH_ACTIVE` | 409 | Another playthrough is in `SETUP` or `ACTIVE` |
| `INVALID_TURN_STATE` | 409 | The action is not allowed in the current state, or the write kept conflicting |
| `NOTHING_TO_UNDO` | 409 | There is no decision to undo |
| `IDEMPOTENCY_CONFLICT` | 409 | Same key, different payload |
| `AI_UNAVAILABLE` | 503 | The provider is unreachable, the model is missing, or `AI_PROVIDER=none` |
| `AI_TIMEOUT` | 504 | The call exceeded its timeout |
| `AI_INVALID_RESPONSE` | 502 | The output failed validation after the repair attempt |
| `UNKNOWN` | 500 | Unexpected server error. Only the error name and message are logged, and no details are returned |

`NETWORK` exists only in the client, for requests that never reached the server.

AI failures during asynchronous work are not HTTP errors on the polling endpoint. They appear as `turnState = FAILED` with `failureReason`, or as job `status = FAILED` with `error`.

### 8.4 Example: play view status

```json
{
  "success": true,
  "data": {
    "id": "6f0c…",
    "adventureTitle": "Draken i bergen",
    "status": "ACTIVE",
    "turnState": "AWAITING_CHECK",
    "currentNode": {
      "id": "a91d…",
      "sequence": 2,
      "type": "SCENE",
      "keySceneName": "Sjön",
      "text": "Väl ute på sjön sitter en jätte på en sten…",
      "boardInstruction": "Ställ båten vid Sjön.",
      "choices": [
        { "id": "talk", "label": "Prata med jätten" },
        { "id": "paddle", "label": "Paddla förbi", "check": { "who": "Den som ror", "ability": "Styrka", "difficulty": "NORMAL" } }
      ],
      "allowCustom": true
    },
    "pendingCheck": { "who": "Den som ror", "ability": "Styrka", "difficulty": "NORMAL", "instruction": "Den som ror slår för Styrka (Normal)." },
    "party": [ { "seat": 1, "playerName": "Lisa", "characterName": "Sir Ebba", "archetype": "Riddaren" } ],
    "keyScene": { "name": "Sjön", "index": 2, "total": 5 },
    "story": { "clues": [], "items": ["Båt"], "npcs": [] },
    "canUndo": true,
    "canRegenerate": false
  }
}
```

---

## 9. Frontend

The SPA lives in `src/client`. `src/app/page.tsx` mounts it through a client-only dynamic import (`ssr: false`). The SPA keeps its own hash router, so Next.js serves one page plus the API.

### 9.1 Screens

| Page | Responsibility |
|---|---|
| `Login` | Shown when the API answers `UNAUTHORIZED`; the token is pasted once per browser |
| `Home` | Continue a game, new adventure, saved adventures, settings |
| `Generator` | Ingredient selection, required/excluded tags, player count, length, number of key scenes (3–40), rule notes, conflict warnings |
| `Generation` | Polls the generation job and shows progress, cancel and error recovery |
| `AdventureOverview` | Editable skeleton with spoilers hidden by default; starts a playthrough |
| `Party` | 1–6 rows: player name, character option or custom archetype, character name; shows roll instructions |
| `Play` | Scene text, board instruction, choices (keys 1–4), custom choice, check panel, combat panel, undo, regenerate, reading mode |
| `StorySoFar` | Chronological story without undone branches |
| `Settings` | Text size and reading mode (stored in the browser); AI status and model (read-only, configured on the server); mock controls in mock mode |

### 9.2 Behaviour rules

- **API client:** `services/index.ts` exports one `api` object, either `httpApi` or `mockApi`, chosen by `NEXT_PUBLIC_API_MODE`. Pages never know which one they use.
- **Login:** on `401`, `httpApi` dispatches an `am:unauthorized` event and `App` shows `LoginPage`. After `POST /api/session` the browser carries the session cookie.
- **Polling:** `usePolling` polls every ~1 s while a job or scene is generating, and stops on a terminal state.
- **Idempotency:** a new UUID `Idempotency-Key` is created per user action. The same key is reused for automatic retries of that action.
- **Disabled inputs:** choice buttons are disabled while a request is in flight, which prevents double submissions.
- **Spoilers:** `SpoilerBlock` hides secrets, obstacles and endings until they are explicitly revealed. The choice is not persisted.
- **Reading mode:** large type, high contrast and minimal chrome, usable on a TV.
- **Strings:** components contain no hard-coded Swedish strings. Everything comes from `i18n/sv.ts`.

### 9.3 Mock-first development

`src/client/mocks/mockApi.ts` implements the same `api` interface in the browser.

- It uses the same pure core (`src/core`) as the server.
- It plays the scripted adventures in `src/shared/scripted`, which cover choice, check, combat, custom choice, failure and ending.
- It stores its data in `localStorage`.
- The Settings page can simulate latency, an offline AI or a failing next call.

The server's fake AI adapter uses the same scripted scenes, so mock and HTTP mode behave alike.

---

## 10. Security

| Concern | Measure |
|---|---|
| Network exposure | `next dev` and `next start` bind to `127.0.0.1`. MongoDB is published only on `127.0.0.1:27018`. Nothing is reachable from other machines |
| DNS rebinding and cross-site requests | `assertLocalRequest` in `route()`: `Host` must be `127.0.0.1`, `localhost` or `[::1]`, and a mutating request that carries `Origin` must come from the app's own host. Otherwise the answer is `403 FORBIDDEN_ORIGIN` |
| Access control | See the list below the table |
| Prompt injection | Custom text and rule notes are passed as labelled data fields. Model output is only a *proposal*, validated against schema and whitelist |
| Untrusted model output | Never executed, never used as file paths or query operators. Rendered as plain text (no HTML) in the UI |
| Input validation | Strict Zod schemas on every body (unknown fields rejected, length limits on free text), body size and content-type limits, and `assertSafeKeys` before writes |
| Database | Credentials only in `.env.local` (`MONGO_URI`, `MONGO_INITDB_ROOT_*`). Fixed query shapes; no `$where` and no filters built from user input |
| Logging | Unexpected errors log only the error name and message. No prompts, story content, tokens or connection strings are logged |
| Secrets | Everything secret lives in the git-ignored `.env.local` and `.env.test.local`. `.env.example` holds placeholders only |
| Telemetry | None in the app |

Access control works like this:

- There are no user accounts. Access is protected by one local token, `API_ACCESS_TOKEN` (32 random bytes, base64url).
- The token is created on the first server start by `src/instrumentation.ts` and appended to the git-ignored `.env.local`. It is never logged or sent to the page.
- The browser presents the token once, on the login screen. After that it carries the cookie `am_session`, an HMAC-SHA256 of the token (`Path=/api; HttpOnly; SameSite=Strict; Max-Age=30 days`).
- Scripts use `Authorization: Bearer`.
- Comparisons use `timingSafeEqual`.
- If no token is configured, every protected route answers `401`.
- To rotate the token, delete its line in `.env.local` and restart. This also ends all sessions.

---

## 11. Testing strategy

All tests use Jest (`npm test`, `npm run test:coverage`). External services are never called. The MongoDB tests use a temporary database, and Ollama is replaced by a scripted `fetch`.

### 11.1 Server and core

| Suite | Scope |
|---|---|
| `src/core/__tests__` | State machine, pacing, story-state reducer, AI validation, views (no spoilers), check instructions, idempotency fingerprints |
| `src/server/db/__tests__` | Repositories against MongoDB: `_id` mapping, optimistic locking, `one_in_progress`, idempotency claim/release, unsafe keys. Skipped unless `MONGO_TEST_URI` is set in `.env.test.local`. Each run uses its own database and drops it afterwards |
| `src/server/http/__tests__` | Envelope, local-request guard, body and header checks |
| `src/server/auth/__tests__` | Token creation in `.env.local`, cookie signing, bearer and cookie checks |
| `src/server/ai/__tests__` | Config parsing, serial queue, fake adapter, and the Ollama client, prompts and adapter with a scripted `fetch` (repair, timeout, unavailable, skeleton batches) |
| `src/server/services/__tests__` | Full playthroughs with the fake adapter: decisions, checks, combat, undo, regenerate, retry, abandon during generation, stale results, startup recovery, job cancel |
| `src/server/__tests__/routes.test.ts` | Route handlers end to end: status codes, envelope, auth, idempotency |

### 11.2 Client

- `src/client/mocks/__tests__` checks that the mock API follows the same contract and rules as the server.
- Component tests with React Testing Library are not set up yet (see §14).

### 11.3 Coverage

Coverage is collected from `src/core` and `src/server`. The 70 % threshold is enforced for `src/core` only. The server folders are reported, and currently lie between about 70 % and 100 %.

### 11.4 Manual

- Run `npm run build` and `npm start`, then a curl smoke test: health, login, list adventures, create → party → start → decide → abandon, and a skeleton job.
- Scenarios S1–S6 from the PRD.
- At least one complete adventure played at a physical table with Ollama, measuring the wait time per scene.

### 11.5 Key acceptance checks

- Required ingredients present and excluded ones absent in the skeleton.
- Different outcomes (`SUCCESS`/`FAILURE`, `WON`/`FLED`/`LOST`) lead to different continuations.
- A flag set early survives a restart and influences a later scene.
- Undo restores the exact previous node and story state.
- A double-click yields one decision.
- The play API never exposes secrets or endings.
- No AI text containing numeric mechanics passes validation.

---

## 12. Configuration

All settings are environment variables in `web/.env.local` (see `web/.env.example`). Jest does not read `.env.local`; test-only values go in `.env.test.local`.

| Variable | Default | Purpose |
|---|---|---|
| `NEXT_PUBLIC_API_MODE` | `mock` | `mock` or `http` (read at build time) |
| `API_ACCESS_TOKEN` | generated | Local access token, written on the first server start |
| `MONGO_INITDB_ROOT_USERNAME` / `MONGO_INITDB_ROOT_PASSWORD` | – | Root user created by the MongoDB container on its first start |
| `MONGO_URI` | – | Connection string, e.g. `mongodb://user:pass@127.0.0.1:27018/?authSource=admin` |
| `MONGO_DB` | `adventure_master` | Database name |
| `AI_PROVIDER` | `none` | `none`, `fake` or `ollama` |
| `AI_MODEL` | – | Ollama model, e.g. `llama3.1:8b` (required for `ollama`) |
| `OLLAMA_BASE_URL` | `http://127.0.0.1:11434` | Ollama address |
| `AI_SCENE_TIMEOUT_MS` | `90000` | Scene timeout |
| `AI_SKELETON_STEP_TIMEOUT_MS` | `300000` | Timeout per skeleton step |
| `AI_HEALTH_TIMEOUT_MS` | `3000` | Timeout for the health check and model list |
| `AI_TEMPERATURE_PERCENT` | `80` | Sampling temperature × 100 |
| `FAKE_AI_LATENCY_MS` | `1500` | Simulated latency of the fake adapter |
| `SEED_DEMO_ADVENTURES` | `true` | Insert the demo adventures on first use |
| `MONGO_TEST_URI` | – | In `.env.test.local` only: enables the MongoDB tests |

Product limits (party size, key scenes, batch size, pacing) are constants in `src/core/limits.ts`, shared by the UI, the mock and the server.

---

## 13. Conventions

- **Language:** code, identifiers, API fields, enum values, collection names, log messages, code comments and commit messages are in English. UI strings and generated story content are in Swedish.
- **Commits and branches:** Conventional Commits (`feat:`, `fix:`, `refactor:`, `docs:`, `test:`, `chore:`). Work happens on `feature/…` or `fix/…` branches and is merged through pull requests.
- **Routes:** every handler is wrapped in `route()`. It applies the guards, maps `DomainError` to the envelope and the error codes in §8.3, and turns anything else into `500 UNKNOWN`.
- **Records vs DTOs:** records (`PlaythroughRecord`, documents) never leave the service layer. Responses are built by `src/core/views.ts`, and play views and the editor DTO are separate types.
- **Pure core:** `src/core` has no I/O and no Next.js or MongoDB imports. Transitions return new records, and time and ids are injected.
- **Validation at the edge:** services parse bodies with Zod before any domain logic runs.

---

## 14. Open technical decisions

| Topic | Notes |
|---|---|
| Default model | Chosen after testing on the target Windows machine (RAM/GPU unknown) |
| Prompt and timeout calibration | Needs real play with Ollama; only scripted tests so far |
| Pre-generation of follow-up scenes | Moved into the MVP if the measured scene latency exceeds ~30 s |
| Fake skeleton | Always the 5-key-scene dragon adventure, whatever `keySceneCount` is requested |
| Frontend component tests | React Testing Library is not added yet (requires approval) |
| Prettier, Husky, CI | Not set up in `web/` yet |
| `frontend/` prototype | Kept for reference; can be removed once `web/` covers everything |
| Production run | `npm start` in a terminal for now; a service or packaged launcher is undecided |
