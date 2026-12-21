import { ok } from '@/server/http/envelope';
import { readJson } from '@/server/http/request';
import { route } from '@/server/http/route';
import { getServices } from '@/server/services';

// GET /api/adventures/{id}: the full skeleton for overview and editing.
export const GET = route<{ id: string }>(async (_request, { id }) => ok(await (await getServices()).adventures.getAdventure(id)));

// PATCH /api/adventures/{id}: save edits to the skeleton.
export const PATCH = route<{ id: string }>(async (request, { id }) =>
  ok(await (await getServices()).adventures.updateAdventure(id, await readJson(request))),
);
