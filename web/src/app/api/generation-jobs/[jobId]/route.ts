import { ok } from '@/server/http/envelope';
import { route } from '@/server/http/route';
import { getServices } from '@/server/services';

// GET /api/generation-jobs/{jobId}: job status, error or adventureId.
export const GET = route<{ jobId: string }>(async (_request, { jobId }) => ok(await (await getServices()).adventures.getGenerationJob(jobId)));

// DELETE /api/generation-jobs/{jobId}: cancel a running job (a finished job is left as it is).
export const DELETE = route<{ jobId: string }>(async (_request, { jobId }) => {
  await (await getServices()).adventures.cancelGenerationJob(jobId);
  return ok(null);
});
