import type { ErrorCode } from './types';

/** Error raised by domain rules. Route handlers map it to `{ success: false, code, message }` with `status`. */
export class DomainError extends Error {
  readonly code: ErrorCode;
  readonly status: number;

  constructor(code: ErrorCode, message: string, status: number) {
    super(message);
    this.name = 'DomainError';
    this.code = code;
    this.status = status;
  }
}

export function fail(code: ErrorCode, message: string, status: number): never {
  throw new DomainError(code, message, status);
}

export const isDomainError = (error: unknown): error is DomainError => error instanceof DomainError;
