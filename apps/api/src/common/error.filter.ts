import { DEFAULT_LOCALE, ERROR_MESSAGES } from '@huellas/shared';
import type { ErrorCode } from '@huellas/shared';
import { Catch, HttpException } from '@nestjs/common';
import type { ArgumentsHost, ExceptionFilter } from '@nestjs/common';
import type { Response } from 'express';
import { PinoLogger } from 'nestjs-pino';
import { AppError } from './app-error.js';
import { fromConstraintViolation, violatedConstraint } from './constraint-errors.js';
import type { ApiErrorCode } from './error-codes.js';

const CODE_BY_STATUS: Partial<Record<number, ErrorCode>> = {
  400: 'BAD_REQUEST',
  401: 'UNAUTHORIZED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  409: 'CONFLICT',
  413: 'PAYLOAD_TOO_LARGE',
  429: 'TOO_MANY_REQUESTS',
  503: 'SERVICE_UNAVAILABLE',
};

/** Gives every failure the same shape and never leaks internal messages. */
@Catch()
export class ErrorFilter implements ExceptionFilter {
  constructor(private readonly logger: PinoLogger) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const { status, code, details } = this.describe(exception);
    const body = { error: { code, message: messageFor(code), details } };

    host.switchToHttp().getResponse<Response>().status(status).json(body);
  }

  private describe(exception: unknown): { status: number; code: ApiErrorCode; details?: unknown } {
    if (exception instanceof AppError) {
      return exception;
    }

    const refused = fromConstraintViolation(exception);
    if (refused) {
      // A service should have refused it first, so it is worth a line.
      this.logger.warn(
        { constraint: violatedConstraint(exception) },
        'Write refused by the database',
      );
      return refused;
    }

    const status = statusOf(exception);
    if (status >= 500) {
      this.logger.error({ err: exception }, 'Unhandled error');
    }
    return { status, code: CODE_BY_STATUS[status] ?? fallbackCode(status) };
  }
}

// Only the generic codes have a text here; the client translates the rest by code.
function messageFor(code: ApiErrorCode): string {
  const messages: Partial<Record<ApiErrorCode, string>> = ERROR_MESSAGES[DEFAULT_LOCALE];
  return messages[code] ?? code;
}

function statusOf(exception: unknown): number {
  if (exception instanceof HttpException) {
    return exception.getStatus();
  }
  // The Express body parser reports a rejected request with a 4xx `status`.
  // A status on any other error says nothing about our response.
  if (
    exception instanceof Error &&
    'status' in exception &&
    typeof exception.status === 'number' &&
    exception.status >= 400 &&
    exception.status < 500
  ) {
    return exception.status;
  }
  return 500;
}

function fallbackCode(status: number): ErrorCode {
  return status < 500 ? 'BAD_REQUEST' : 'INTERNAL_ERROR';
}
