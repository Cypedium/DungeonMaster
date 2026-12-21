import type { AdventureMasterApi } from './api';
import { httpApi } from './httpApi';
import { mockApi } from '../mocks/mockApi';

/** True unless NEXT_PUBLIC_API_MODE=http. The mock runs entirely in the browser and persists to localStorage. */
export const isMockMode = process.env.NEXT_PUBLIC_API_MODE !== 'http';

export const api: AdventureMasterApi = isMockMode ? mockApi : httpApi;

export { newIdempotencyKey, UNAUTHORIZED_EVENT } from './api';
export { ApiError, errorCodeOf } from './apiError';
