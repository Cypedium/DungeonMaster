import { always, playthroughAction } from '@/server/http/playthroughAction';

// PUT /api/playthroughs/{id}/party: set the party ({ members }, 1-6), only in SETUP. Requires Idempotency-Key.
export const PUT = playthroughAction((service) => service.setParty, always(200));
