import { UNAUTHORIZED_EVENT, type AdventureMasterApi } from './api';
import { ApiError } from './apiError';
import type { ErrorCode, PlaythroughView } from './types';

// HTTP client for the Next.js route handlers (technical-description.md §8).
// Every response uses the envelope { success, data } or { success: false, code, message }.

interface Envelope<T> {
  success: boolean;
  data?: T;
  code?: ErrorCode;
  message?: string;
}

async function request<T>(method: string, path: string, body?: unknown, idempotencyKey?: string): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;

  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError('NETWORK', 'Network request failed', 0);
  }

  let envelope: Envelope<T> | undefined;
  try {
    envelope = (await response.json()) as Envelope<T>;
  } catch {
    envelope = undefined;
  }

  if (!response.ok || !envelope?.success) {
    const code = envelope?.code ?? 'UNKNOWN';
    // A rejected login is answered on the login screen itself; anything else asks the app to show it.
    if (code === 'UNAUTHORIZED' && path !== '/session') window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
    throw new ApiError(code, envelope?.message ?? response.statusText, response.status);
  }
  return envelope.data as T;
}

export const httpApi: AdventureMasterApi = {
  health: () => request('GET', '/health'),
  login: (token) => request('POST', '/session', { token }),
  listModels: () => request('GET', '/ai/models'),

  generateAdventure: (config) => request('POST', '/adventures/generate', config),
  getGenerationJob: (jobId) => request('GET', `/generation-jobs/${jobId}`),
  cancelGenerationJob: (jobId) => request('DELETE', `/generation-jobs/${jobId}`),

  listAdventures: () => request('GET', '/adventures'),
  getAdventure: (id) => request('GET', `/adventures/${id}`),
  updateAdventure: (id, patch) => request('PATCH', `/adventures/${id}`, patch),

  createPlaythrough: (adventureId) => request('POST', '/playthroughs', { adventureId }),
  getCurrentPlaythrough: async () => {
    try {
      return await request<PlaythroughView>('GET', '/playthroughs/current');
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) return null;
      throw error;
    }
  },
  getPlaythrough: (id) => request('GET', `/playthroughs/${id}`),
  setParty: (id, party, key) => request('PUT', `/playthroughs/${id}/party`, { members: party }, key),
  startPlaythrough: (id, key) => request('POST', `/playthroughs/${id}/start`, {}, key),
  submitDecision: (id, decision, key) => request('POST', `/playthroughs/${id}/decisions`, decision, key),
  undo: (id, key) => request('POST', `/playthroughs/${id}/undo`, {}, key),
  regenerate: (id, key) => request('POST', `/playthroughs/${id}/regenerate`, {}, key),
  retry: (id, key) => request('POST', `/playthroughs/${id}/retry`, {}, key),
  abandon: (id, key) => request('POST', `/playthroughs/${id}/abandon`, {}, key),
  getStory: (id) => request('GET', `/playthroughs/${id}/nodes`),
};
