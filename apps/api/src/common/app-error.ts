import type { ApiErrorCode } from './error-codes.js';

/** An expected failure that is reported to the client with its code. */
export class AppError extends Error {
  constructor(
    readonly code: ApiErrorCode,
    readonly status: number,
    readonly details?: unknown,
  ) {
    super(code);
    this.name = 'AppError';
  }
}
