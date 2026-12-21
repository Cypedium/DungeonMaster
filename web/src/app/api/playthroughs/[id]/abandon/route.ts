import { always, playthroughAction } from '@/server/http/playthroughAction';

// POST /api/playthroughs/{id}/abandon: abandon the playthrough. Requires Idempotency-Key.
export const POST = playthroughAction((service) => service.abandon, always(200));
