import { ok } from '@/server/http/envelope';
import { route } from '@/server/http/route';
import { getServices } from '@/server/services';

// GET /api/playthroughs/current: the playthrough in SETUP or ACTIVE, or 404.
export const GET = route(async () => ok(await (await getServices()).playthroughs.getCurrentPlaythrough()));
