# Adventure Master – web (Next.js)

Full-stack app for the local AI game master: the UI and, step by step, the backend (Next.js route handlers, MongoDB, Ollama).
It replaces the Vite prototype in `../frontend`, which is kept as a reference until this app is verified.

## Run

```bash
cd web
npm install
cp .env.example .env.local   # optional, defaults to the mock API
npm run dev                  # http://127.0.0.1:3000
```

The server binds to `127.0.0.1` only. The app is meant to run on the game master's own machine.

| Script | What it does |
|---|---|
| `npm run dev` | Development server |
| `npm run build` / `npm start` | Production build and server |
| `npm run lint` | ESLint (`eslint-config-next`) |
| `npm run typecheck` | TypeScript, no emit |
| `npm test` / `npm run test:coverage` | Jest; coverage threshold 70 % for `src/core` |

## API mode

| `NEXT_PUBLIC_API_MODE` | Behaviour |
|---|---|
| `mock` (default) | In-browser mock API (`src/client/mocks/`), persisted in `localStorage`. Two scripted adventures are seeded: "Draken i bergen" (5 key scenes) and "Drakens sista ed" (20 key scenes). |
| `http` | The UI calls same-origin route handlers under `/api` (not implemented yet, see roadmap). |

## Structure

| Path | Contents |
|---|---|
| `src/app/` | Next.js App Router. A single route serves the hash-routed SPA, rendered client-side only. |
| `src/client/` | The SPA: pages, components, hooks, context, Swedish UI strings (`i18n/sv.ts`), API clients and the mock API. |
| `src/core/` | **Domain core**: pure TypeScript with no Next.js, database or browser dependencies. Shared by the mock API and the future route handlers. |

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
The mock's scripted "AI" (`src/client/mocks/fakeAi.ts`) works the same way the server's AI adapter will.

## Roadmap

1. ✅ Next.js app with the SPA ported.
2. ✅ Domain core and the mock API running on it.
3. MongoDB: collections and repositories for adventures, playthroughs, generation jobs and idempotency keys.
4. Route handlers under `/api` implementing the existing REST contract.
5. AI adapters: a fake adapter built on the scripted scenes, then Ollama with JSON Schema output.
6. Background job runner for skeleton and scene generation.
