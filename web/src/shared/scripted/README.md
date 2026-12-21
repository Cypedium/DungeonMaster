# Scripted adventures (`src/shared/scripted`)

Pure TypeScript shared by the browser and the server: no DOM, no Node APIs, no storage.

| Module | Contents |
|---|---|
| `dragonAdventure.ts` | "Draken i bergen" (5 key scenes): demo adventure and the skeleton every scripted generation returns |
| `oathAdventure.ts` | "Drakens sista ed" (20 key scenes, one per chapter of the story) |
| `dragonScenes.ts`, `oathScenes.ts` | Scene graphs: each template is a function of the story so far |
| `scriptedScene.ts` | `scriptedScene()`: answers a generation request from the graphs, like an AI adapter |

Used by the in-browser mock API (`src/client/mocks/mockApi.ts`), the server's `FakeAiAdapter`
(`src/server/ai/fakeAdapter.ts`) and the demo seed (`src/server/services/startup.ts`).
