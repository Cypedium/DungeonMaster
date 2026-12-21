import { always, playthroughAction } from '@/server/http/playthroughAction';

// POST /api/playthroughs/{id}/regenerate: regenerate the current node before any decision. Requires Idempotency-Key.
export const POST = playthroughAction((service) => service.regenerate, always(202));
