# Äventyrsmästaren – frontend

React + TypeScript + Vite SPA for the AI game master. See [../technical-description.md](../technical-description.md) for the full design.

## Run

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # typecheck + production build to dist/
```

## API modes

| `VITE_API_MODE` | Behaviour |
|---|---|
| `mock` (default) | In-browser mock API (`src/mocks/`). Data is stored in `localStorage`; two demo adventures are pre-seeded: "Draken i bergen" (5 key scenes) and "Drakens sista ed" (20 key scenes, one per chapter of `📖 Drakens sista ed.md`). Missing seeds are added to an existing mock DB on load. |
| `http` | Calls the Spring Boot backend via `/api` (proxied to `127.0.0.1:8080` in dev). |

Copy `.env.example` to `.env.local` to change the mode.

## Mock mode

- The mock "AI" always produces the dragon adventure, using your title, player count and rule notes.
- Scenes follow scripted graphs (`src/mocks/dragonScenes.ts`, `src/mocks/oathScenes.ts`) that react to earlier decisions (flags, clues, items, NPC attitudes) and to some keywords in custom choices.
- **Settings → Mock-AI** controls the simulated AI latency, can take the AI offline, can fail the next AI call, and can reset all mock data.

## Structure

| Path | Content |
|---|---|
| `src/pages/` | One component per screen |
| `src/components/` | Shared UI (scene card, choices, check/combat panels, ingredient picker) |
| `src/services/` | API contract (`api.ts`), DTO types, HTTP client, mode switch (`index.ts`) |
| `src/mocks/` | Mock API, demo adventure, scripted scenes, story state reducer |
| `src/i18n/sv.ts` | All Swedish UI strings |
| `src/router.ts` | Minimal hash router |

Conventions: code and comments in English, UI text in Swedish via `i18n/sv.ts`.
