import type { Request } from 'express';
import type { PinoLogger } from 'nestjs-pino';
import type { Check, RateLimitService } from '../rate-limit/index.js';
import { AppError } from './app-error.js';

/**
 * Like `enforce`, but answering what was spent, so that it can be given back when
 * the request ends up doing nothing.
 */
export async function takeAllowance(
  rates: RateLimitService,
  logger: PinoLogger,
  request: Request,
  checks: Check[],
): Promise<bigint[]> {
  const taken = await rates.consume(checks);
  if (taken.ok) return taken.ids;

  logger.warn({ bucket: taken.bucket }, 'Rate limit reached');
  request.res?.setHeader('Retry-After', taken.retryAfterSeconds);
  throw new AppError('TOO_MANY_REQUESTS', 429);
}
