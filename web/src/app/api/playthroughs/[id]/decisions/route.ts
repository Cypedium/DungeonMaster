import { acceptedWhileGenerating, playthroughAction } from '@/server/http/playthroughAction';

// POST /api/playthroughs/{id}/decisions: choiceId | customText | checkResult | combatResult.
// 200 while a check is pending, 202 while a scene is generating. Requires Idempotency-Key.
export const POST = playthroughAction((service) => service.submitDecision, acceptedWhileGenerating);
