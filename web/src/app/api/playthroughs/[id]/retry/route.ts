import { always, playthroughAction } from '@/server/http/playthroughAction';

// POST /api/playthroughs/{id}/retry: retry after FAILED. Requires Idempotency-Key.
export const POST = playthroughAction((service) => service.retry, always(202));
