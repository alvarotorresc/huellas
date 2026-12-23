import type { ErrorCode } from '@huellas/shared';

/** An expected failure that is reported to the client with its code. */
export class AppError extends Error {
  constructor(
    readonly code: ErrorCode,
    readonly status: number,
    readonly details?: unknown,
  ) {
    super(code);
    this.name = 'AppError';
  }
}
