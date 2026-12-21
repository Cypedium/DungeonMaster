import { ok } from '@/server/http/envelope';
import { route } from '@/server/http/route';
import { getServices } from '@/server/services';

// GET /api/playthroughs/{id}: the play view (status, turn state, current node, pending check, party, progress).
export const GET = route<{ id: string }>(async (_request, { id }) => ok(await (await getServices()).playthroughs.getPlaythrough(id)));
