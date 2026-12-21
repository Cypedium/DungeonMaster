import { ok } from '@/server/http/envelope';
import { route } from '@/server/http/route';
import { getServices } from '@/server/services';

// GET /api/ai/models: models available in the local AI provider.
export const GET = route(async () => ok(await (await getServices()).adventures.listModels()));
