import { always, playthroughAction } from '@/server/http/playthroughAction';

// POST /api/playthroughs/{id}/undo: undo the latest decision. Requires Idempotency-Key.
export const POST = playthroughAction((service) => service.undo, always(200));
