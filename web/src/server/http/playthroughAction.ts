import type { PlaythroughView } from '@/core/types';
import { getServices, type Services } from '../services';
import { ok } from './envelope';
import { idempotencyKeyOf, readJson } from './request';
import { route } from './route';

type Action = (
  service: Services['playthroughs'],
) => (id: string, body: unknown, key: string) => Promise<PlaythroughView>;

/**
 * POST/PUT routes under /playthroughs/{id}: require an Idempotency-Key, parse the body and run the action.
 * `status` picks the success code from the resulting view (202 while a scene is generating).
 */
export function playthroughAction(action: Action, status: (view: PlaythroughView) => number) {
  return route<{ id: string }>(async (request, { id }) => {
    const key = idempotencyKeyOf(request);
    const body = await readJson(request);
    const view = await action((await getServices()).playthroughs)(id, body, key);
    return ok(view, status(view));
  });
}

export const always = (code: number) => () => code;
export const acceptedWhileGenerating = (view: PlaythroughView) => (view.turnState === 'GENERATING' ? 202 : 200);
