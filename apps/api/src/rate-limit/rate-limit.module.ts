import { Global, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { z } from 'zod';
import { DefaultLimitGuard } from './default-limit.guard.js';
import { RateLimitService, TRUSTED_PROXY_HOPS } from './rate-limit.service.js';

const hops = z.coerce.number().int().min(0).max(5).default(0);

/**
 * In production the number of proxies has to be said: left at zero behind one,
 * every visitor would share a single allowance and a single lock.
 */
export function parseTrustedHops(source: Record<string, string | undefined>): number {
  const value = source.TRUSTED_PROXY_HOPS || undefined;
  if (source.NODE_ENV === 'production' && value === undefined) {
    throw new Error('TRUSTED_PROXY_HOPS is required in production: 0 with nothing in front');
  }
  return hops.parse(value);
}

@Global()
@Module({
  providers: [
    { provide: TRUSTED_PROXY_HOPS, useFactory: () => parseTrustedHops(process.env) },
    RateLimitService,
    { provide: APP_GUARD, useClass: DefaultLimitGuard },
  ],
  exports: [RateLimitService],
})
export class RateLimitModule {}
