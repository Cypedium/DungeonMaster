import { isDomainError } from '@/core/errors';
import { errorResponse } from './envelope';
import { assertLocalRequest } from './request';

// Wraps every route handler: the local-request guard first, then the handler, and one place that
// turns errors into the response envelope (technical-description.md §8.3).

export interface RouteParams<P extends Record<string, string> = Record<string, never>> {
  params: Promise<P>;
}

type Handler<P extends Record<string, string>> = (request: Request, params: P) => Promise<Response>;

export function route<P extends Record<string, string> = Record<string, never>>(handler: Handler<P>) {
  return async (request: Request, context?: RouteParams<P>): Promise<Response> => {
    try {
      assertLocalRequest(request);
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
