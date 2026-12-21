import type { AdventureMasterApi } from './api';
import { httpApi } from './httpApi';
import { mockApi } from '../mocks/mockApi';

/** True unless VITE_API_MODE=http. The mock runs entirely in the browser and persists to localStorage. */
export const isMockMode = import.meta.env.VITE_API_MODE !== 'http';

export const api: AdventureMasterApi = isMockMode ? mockApi : httpApi;

export { newIdempotencyKey } from './api';
export { ApiError, errorCodeOf } from './apiError';
