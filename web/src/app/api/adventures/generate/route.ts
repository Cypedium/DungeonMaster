import { ok } from '@/server/http/envelope';
import { readJson } from '@/server/http/request';
import { route } from '@/server/http/route';
import { getServices } from '@/server/services';

// POST /api/adventures/generate: validate the config and start a skeleton generation job.
export const POST = route(async (request) => ok(await (await getServices()).adventures.generateAdventure(await readJson(request)), 202));
