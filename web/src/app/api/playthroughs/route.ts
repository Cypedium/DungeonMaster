import { ok } from '@/server/http/envelope';
import { readJson } from '@/server/http/request';
import { route } from '@/server/http/route';
import { getServices } from '@/server/services';

// POST /api/playthroughs: create a playthrough ({ adventureId }) in SETUP.
export const POST = route(async (request) => ok(await (await getServices()).playthroughs.createPlaythrough(await readJson(request)), 201));
