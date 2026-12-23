import { Inject, Injectable } from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import type { Request, Response } from 'express';
import { AppError } from '../common/app-error.js';
import { DEFAULT_LIMIT } from './limits.js';
import { clientAddress } from './origin.js';
import { TRUSTED_PROXY_HOPS } from './rate-limit.service.js';

/** The limit every route has. Named limits are enforced by the services. */
@Injectable()
export class DefaultLimitGuard implements CanActivate {
  private readonly hits = new Map<string, number[]>();
  private sweptAt = 0;

  constructor(@Inject(TRUSTED_PROXY_HOPS) private readonly trustedHops: number) {}

  canActivate(context: ExecutionContext): boolean {
    const http = context.switchToHttp();
    const request = http.getRequest<Request>();
    // Monitoring asks often and must never be turned away.
    if (request.path === '/health') return true;

    const now = Date.now();
    const since = now - DEFAULT_LIMIT.windowSeconds * 1000;
    this.sweep(now, since);

    const address = clientAddress(request, this.trustedHops);
    const recent = (this.hits.get(address) ?? []).filter((at) => at > since);
    this.hits.set(address, recent);
    if (recent.length >= DEFAULT_LIMIT.limit) {
      const retryAfter = Math.ceil((recent[0]! - since) / 1000);
      http.getResponse<Response>().setHeader('Retry-After', Math.max(1, retryAfter));
      throw new AppError('TOO_MANY_REQUESTS', 429);
    }
    recent.push(now);
    return true;
  }

  /** Drops the addresses that went quiet, once per window. */
  private sweep(now: number, since: number): void {
    if (this.sweptAt > since) return;
    this.sweptAt = now;
    for (const [address, hits] of this.hits) {
      if (hits.every((at) => at <= since)) this.hits.delete(address);
    }
  }
}
