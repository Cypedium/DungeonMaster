import { ok } from '@/server/http/envelope';
import { route } from '@/server/http/route';
import { getServices } from '@/server/services';

// GET /api/adventures: saved adventures, newest first.
export const GET = route(async () => ok(await (await getServices()).adventures.listAdventures()));
