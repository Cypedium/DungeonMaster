import { fail, isDomainError } from '@/core/errors';
import { isAuthorized, readAccessToken } from '../auth/accessToken';
import { errorResponse } from './envelope';
import { assertLocalRequest } from './request';

// Wraps every route handler: the local-request guard, the access token check, then the handler,
// and one place that turns errors into the response envelope (technical-description.md §8.3).

export interface RouteParams<P extends Record<string, string> = Record<string, never>> {
  params: Promise<P>;
}

type Handler<P extends Record<string, string>> = (request: Request, params: P) => Promise<Response>;

export interface RouteOptions {
  /** Skip the access token check: only for the health check and the login itself. */
  public?: boolean;
}

/** Requires the access token (bearer header or session cookie). Without a configured token nothing gets through. */
export function assertAuthorized(request: Request): void {
  const token = readAccessToken();
  if (!token) fail('UNAUTHORIZED', 'API_ACCESS_TOKEN is not configured; restart the server to generate it', 401);
  if (!isAuthorized(request, token)) fail('UNAUTHORIZED', 'Missing or invalid access token', 401);
}

export function route<P extends Record<string, string> = Record<string, never>>(handler: Handler<P>, options: RouteOptions = {}) {
  return async (request: Request, context?: RouteParams<P>): Promise<Response> => {
    try {
      assertLocalRequest(request);
      if (!options.public) assertAuthorized(request);
      const params = (await context?.params) ?? ({} as P);
      return await handler(request, params);
    } catch (error) {
      if (isDomainError(error)) return errorResponse(error.code, error.message, error.status);
      // Unexpected: log the type and message only (no request bodies, no connection strings).
      const { name, message } = error instanceof Error ? error : { name: 'Error', message: String(error) };
      console.error(`[api] ${request.method} ${new URL(request.url).pathname} failed: ${name}: ${message}`);
      return errorResponse('UNKNOWN', 'Internal server error', 500);
    }
  };
}
