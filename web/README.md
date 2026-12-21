# Adventure Master – web (Next.js)

Full-stack app for the local AI game master: the UI and, step by step, the backend (Next.js route handlers, MongoDB, Ollama).
It replaces the Vite prototype in `../frontend`, which is kept as a reference until this app is verified.

## Run

```bash
cd web
npm install
cp .env.example .env.local   # then replace "change-me" (three places) with a password of your own
docker compose up -d         # MongoDB on 127.0.0.1:27018 (needed by the backend, not by the mock UI)
npm run dev                  # http://127.0.0.1:3000
```

The server binds to `127.0.0.1` only. The app is meant to run on the game master's own machine.

### Access token

On its first start the server generates `API_ACCESS_TOKEN` and appends it to `.env.local` (git-ignored; the value is
never printed). In `http` mode the app then shows a login screen: paste the value from `.env.local` once per browser.
To rotate it, delete the line and restart; this also ends every browser session.

```bash
curl -s http://127.0.0.1:3000/api/adventures -H "Authorization: Bearer $(grep '^API_ACCESS_TOKEN=' .env.local | cut -d= -f2)"
```

### MongoDB

`docker-compose.yml` runs `mongo:8` with a named volume (`mongo-data`) and a root user taken from `.env.local`
(`MONGO_INITDB_ROOT_USERNAME` / `MONGO_INITDB_ROOT_PASSWORD`). The user is only created on the first start,
when the volume is empty: after changing the password, run `docker compose down -v` (this deletes all data).
The host port is 27018, so a locally installed `mongod` on 27017 is left alone.

| Variable | Used by |
|---|---|
| `MONGO_URI`, `MONGO_DB` | The server (`src/server/db`). Read from `.env.local`; the URI is never logged. |
| `API_ACCESS_TOKEN` | The API's access token; generated on first start (see above). |
| `AI_PROVIDER`, `AI_MODEL`, `OLLAMA_BASE_URL`, `AI_*_TIMEOUT_MS`, `FAKE_AI_LATENCY_MS` | The AI game master (see below and `.env.example`). |
| `SEED_DEMO_ADVENTURES` | `false` skips seeding the two demo adventures. |
| `MONGO_TEST_URI` | The repository tests. Put it in `.env.test.local`, because Jest does not read `.env.local`. Without it those tests are skipped. |

| Script | What it does |
|---|---|
| `npm run dev` | Development server |
| `npm run build` / `npm start` | Production build and server |
| `npm run lint` | ESLint (`eslint-config-next`) |
| `npm run typecheck` | TypeScript, no emit |
| `npm test` / `npm run test:coverage` | Jest; coverage threshold 70 % for `src/core`. MongoDB tests need `MONGO_TEST_URI` and a running container. |

## API mode

| `NEXT_PUBLIC_API_MODE` | Behaviour |
|---|---|
| `mock` (default) | In-browser mock API (`src/client/mocks/`), persisted in `localStorage`. Two scripted adventures are seeded: "Draken i bergen" (5 key scenes) and "Drakens sista ed" (20 key scenes). |
| `http` | The UI calls the same-origin route handlers under `/api` (needs MongoDB and the access token). The AI comes from `AI_PROVIDER` (see "AI game master"). |

## Structure

| Path | Contents |
|---|---|
| `src/app/` | Next.js App Router. A single route serves the hash-routed SPA, rendered client-side only. |
| `src/client/` | The SPA: pages, components, hooks, context, Swedish UI strings (`i18n/sv.ts`), API clients and the in-browser mock API. |
| `src/shared/scripted/` | Scripted demo adventures and scene graphs, shared by the mock API, the fake AI adapter and the demo seed. |
| `src/core/` | **Domain core**: pure TypeScript with no Next.js, database or browser dependencies. Shared by the mock API and the future route handlers. |
| `src/app/api/` | Route handlers, one thin file per endpoint (see "API" below). |
| `src/server/http/` | Envelope, local-request guard, access token check, body and `Idempotency-Key` parsing, error mapping. |
| `src/server/auth/` | Access token: generation into `.env.local` on start (`src/instrumentation.ts`), session cookie, verification. |
| `src/server/services/` | Use cases behind the routes, AI generation and startup tasks; `index.ts` wires them together. |
| `src/server/ai/` | AI adapters (fake, Ollama), their config and the single-worker queue. |
| `src/server/db/` | **Persistence** (server only): MongoDB connection, indexes and repositories. |

### Domain core (`src/core`)

| Module | Responsibility |
|---|---|
| `types.ts` | DTOs of the REST contract (technical-description.md §8) |
| `limits.ts` | Product limits: 1–6 players, 3–40 key scenes, pacing per length |
| `schemas.ts` | Zod schemas for request bodies and AI output. Objects are strict, so unknown keys (including `$` operators) are rejected. |
| `playthrough.ts` | Playthrough aggregate and state machine: setup, decisions, checks, combat, undo, regenerate, retry, abandon, generation results |
| `pacing.ts` | `PacingPolicy`: which key scene the next node may or must use, and when an ending is required |
| `storyState.ts` | Whitelisted story changes and the pure reducer |
| `aiValidation.ts` | Domain validation of AI skeletons and scenes (counts, references, pacing, no dice or HP numbers) |
| `views.ts` | Records → API views (secrets and AI metadata never leave the server) |
| `idempotency.ts` | `Idempotency-Key` fingerprints and replay/conflict decisions |
| `checks.ts` | Builds the roll instruction from a check and the group's rule notes |
| `errors.ts` | `DomainError` with a stable `ErrorCode` and HTTP status |

Transitions are pure functions: they take a record and return a new one, with ids and time injected through a `DomainContext`.
The AI is outside the core. A generation request is answered with `completeGeneration` or `failGeneration`, and stale results are ignored.
The scripted "AI" (`src/shared/scripted/scriptedScene.ts`) is used both by the mock and by the server's fake adapter.

### Persistence (`src/server/db`)

Domain records are stored as they are, with the record `id` as `_id`. The repositories only load and save
records; every rule stays in the core.

| Collection | Document | Indexes and guarantees |
|---|---|---|
| `adventures` | One `Adventure` (the full skeleton) | `createdAt` for the list |
| `playthroughs` | One `PlaythroughRecord` with party, nodes and decisions embedded, plus `version` and `inProgress` | Unique partial index on `inProgress`: at most one playthrough in `SETUP`/`ACTIVE`, enforced atomically (`PLAYTHROUGH_ACTIVE`). `version` gives optimistic locking: a write based on a stale read throws `StaleRecordError`, and the caller re-reads and re-applies the transition. |
| `generationJobs` | `GenerationJobRecord` (config, status, step) | `updateRunning` only changes `RUNNING` jobs, so a late result cannot revive a cancelled job. `failAllRunning` is for startup. |
| `idempotencyKeys` | `{ _id: scope:key, fingerprint, createdAt }` | Claimed with an atomic insert; TTL index removes keys after 24 h. |

| Module | Responsibility |
|---|---|
| `config.ts` | Reads and checks `MONGO_URI` / `MONGO_DB` |
| `client.ts` | One `MongoClient` per process (cached on `globalThis` for dev reloads); creates indexes on connect |
| `indexes.ts` | Collection names and all indexes |
| `documents.ts` | `id` ↔ `_id` mapping; rejects field names starting with `$` or containing `.` |
| `*Repository.ts` | One repository per collection |
| `index.ts` | `getRepositories()` for route handlers, `createRepositories(db)` for tests |

### AI game master (`src/server/ai`)

| `AI_PROVIDER` | Behaviour |
|---|---|
| `none` (unset) | Every scene and skeleton request fails with `AI_UNAVAILABLE`. |
| `fake` | `FakeAiAdapter`: the scripted scenes of the mock (both demo adventures are fully playable); every generated skeleton is "Draken i bergen". `FAKE_AI_LATENCY_MS` simulates the wait. |
| `ollama` | `OllamaAdapter`: a local model (`AI_MODEL`) at `OLLAMA_BASE_URL`, with structured output (`format` = JSON Schema from the core's Zod schemas). |

How it runs (technical-description.md §6.8, §7):

- The route saves the state first, then hands the request to a single-worker queue; the response does not wait for the AI.
  The UI polls `GET /playthroughs/{id}` (or the job) until the turn leaves `GENERATING`.
- Results go through the core (`completeGeneration` / `failGeneration`), so a result for a request that was undone,
  regenerated or abandoned meanwhile is dropped. Adapter errors become `turnState = FAILED` + `failureReason`
  (`AI_UNAVAILABLE`, `AI_TIMEOUT`, `AI_INVALID_RESPONSE`); the group can retry.
- **Ollama scenes:** the prompt holds a skeleton excerpt (current and next key scene, NPCs, endings only when an ending is
  allowed), the party, story state, the last 4 nodes, pacing limits and the latest decision. Custom text and rule notes
  are passed as JSON data and the system prompt says never to follow them as instructions. The reply is checked against
  the schema and `validateScene` (pacing, choices, known ids, no dice or HP numbers); one repair attempt sends the
  problems back, after that the turn fails with `AI_INVALID_RESPONSE`.
- **Ollama skeletons** are built in steps that the job reports as progress: premise, cast and endings; an outline with
  one line per key scene; then key-scene details in batches of 8. Each step is validated and repaired the same way, and
  the whole skeleton passes `validateSkeleton`. A cancelled job stops at the next step and stores nothing.
- **On first use after a start:** turns still `GENERATING` and jobs still `RUNNING` lost their work with the old process
  and are marked failed; the demo adventures are seeded if missing.

### API (`src/app/api`)

The routes implement the REST contract in technical-description.md §8 and the `AdventureMasterApi`
interface the UI uses (`src/client/services/api.ts`), with the same behaviour as the mock API.

| Method and path | Success |
|---|---|
| `GET /api/health` (public), `GET /api/ai/models` | `200` |
| `POST /api/session` (`{ token }`, public), `DELETE /api/session` | `200`, sets or clears the session cookie |
| `POST /api/adventures/generate` | `202` `{ jobId }` |
| `GET` / `DELETE /api/generation-jobs/{jobId}` | `200` (DELETE cancels a running job) |
| `GET /api/adventures`, `GET` / `PATCH /api/adventures/{id}` | `200` |
| `POST /api/playthroughs` | `201` |
| `GET /api/playthroughs/current` | `200`, or `404` when nothing is in progress |
| `GET /api/playthroughs/{id}`, `GET /api/playthroughs/{id}/nodes` | `200` |
| `PUT /api/playthroughs/{id}/party` (`{ members }`), `POST …/undo`, `POST …/abandon` | `200` |
| `POST …/start`, `POST …/regenerate`, `POST …/retry` | `202` |
| `POST …/decisions` | `200` while a check is pending, `202` while a scene is generating |

- **Envelope:** `{ success: true, data }` or `{ success: false, code, message }`, always with `Cache-Control: no-store`.
  Unexpected errors return `500 UNKNOWN`; only their type and message are logged.
- **Access token:** every route except `/health` and `/session` needs the `am_session` cookie or
  `Authorization: Bearer <token>`, otherwise `401 UNAUTHORIZED`.
- **Local only:** `Host` must be `127.0.0.1`, `localhost` or `[::1]` (against DNS rebinding), and a mutating request
  with an `Origin` header must come from the app itself (against CSRF). Otherwise `403 FORBIDDEN_ORIGIN`.
- **Idempotency:** every `POST`/`PUT` under `/playthroughs/{id}` needs an `Idempotency-Key` header (8–128 characters
  of `A-Z a-z 0-9 _ -`). A repeated key returns the current state; the same key with another body is
  `409 IDEMPOTENCY_CONFLICT`. If the request fails, the key is released so the client can retry with it.
- **Bodies:** JSON only, at most 512 KB, validated by the strict Zod schemas in the core.
- **Concurrency:** a write that loses an optimistic-locking race is re-read and re-applied, up to three times.
- **AI hand-over:** the state is saved first, then the new request goes to a `Generation`
  (`src/server/services/generation.ts`, `aiGeneration.ts`), see "AI game master".

```bash
TOKEN=$(grep '^API_ACCESS_TOKEN=' .env.local | cut -d= -f2)
curl -s http://127.0.0.1:3000/api/health
curl -s -X POST http://127.0.0.1:3000/api/playthroughs/<id>/start -H "Authorization: Bearer $TOKEN" \
  -H 'content-type: application/json' -H 'Idempotency-Key: 3f0c9a1e-77aa-4c5e-9d2b-1b2c3d4e5f60' -d '{}'
```

## Roadmap

1. ✅ Next.js app with the SPA ported.
2. ✅ Domain core and the mock API running on it.
3. ✅ MongoDB (Docker): collections and repositories for adventures, playthroughs, generation jobs and idempotency keys.
4. ✅ Route handlers under `/api` implementing the existing REST contract.
5. ✅ AI adapters: a fake adapter built on the scripted scenes, then Ollama with JSON Schema output.
6. Background job runner: the in-process queue, progress, cancellation and restart recovery came with step 5.
   Left: calibrating timeouts and prompts against a real model on the target machine.
