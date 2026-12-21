import { always, playthroughAction } from '@/server/http/playthroughAction';

// POST /api/playthroughs/{id}/start: SETUP -> ACTIVE and request the opening scene. Requires Idempotency-Key.
export const POST = playthroughAction((service) => service.start, always(202));
