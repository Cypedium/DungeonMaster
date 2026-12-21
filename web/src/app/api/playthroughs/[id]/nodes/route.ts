import { ok } from '@/server/http/envelope';
import { route } from '@/server/http/route';
import { getServices } from '@/server/services';

// GET /api/playthroughs/{id}/nodes: the story so far (non-undone nodes and decisions).
export const GET = route<{ id: string }>(async (_request, { id }) => ok(await (await getServices()).playthroughs.getStory(id)));
