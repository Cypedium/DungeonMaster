import { ok } from '@/server/http/envelope';
import { route } from '@/server/http/route';
import { getServices } from '@/server/services';

// GET /api/health: backend and AI status.
export const GET = route(async () => ok(await (await getServices()).adventures.health()));
