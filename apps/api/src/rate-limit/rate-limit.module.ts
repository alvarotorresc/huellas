import { Global, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { z } from 'zod';
import { DefaultLimitGuard } from './default-limit.guard.js';
import { RateLimitService, TRUSTED_PROXY_HOPS } from './rate-limit.service.js';

const hops = z.coerce.number().int().min(0).max(5).default(0);

@Global()
@Module({
  providers: [
    { provide: TRUSTED_PROXY_HOPS, useFactory: () => hops.parse(process.env.TRUSTED_PROXY_HOPS) },
    RateLimitService,
    { provide: APP_GUARD, useClass: DefaultLimitGuard },
  ],
  exports: [RateLimitService],
})
export class RateLimitModule {}
