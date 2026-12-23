import { Inject, Injectable } from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import type { Request, Response } from 'express';
import { AppError } from '../common/app-error.js';
import { DEFAULT_LIMIT, MEDIA_LIMIT } from './limits.js';
import { clientAddress, siteSubject } from './origin.js';
import { TRUSTED_PROXY_HOPS } from './rate-limit.service.js';

const isPhotoRequest = (request: Request) =>
  (request.method === 'GET' || request.method === 'HEAD') &&
  request.path.startsWith('/api/v1/media/');

/**
 * The general limit of a whole IPv6 site, as a multiple of the one of an address.
 * Generous: a mobile carrier puts many people behind one /48.
 */
const SITE_REQUESTS_SHARE = 10;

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

    const rule = isPhotoRequest(request) ? MEDIA_LIMIT : DEFAULT_LIMIT;
    const now = Date.now();
    // Both rules count over the same window, so one sweep serves them.
    const since = now - rule.windowSeconds * 1000;
    this.sweep(now, since);

    const counted = [
      { key: `${rule.bucket}:${clientAddress(request, this.trustedHops)}`, limit: rule.limit },
    ];
    const site = siteSubject(request, this.trustedHops);
    if (site) {
      counted.push({ key: `${rule.bucket}:${site}`, limit: rule.limit * SITE_REQUESTS_SHARE });
    }
    const windows = counted.map(({ key, limit }) => {
      const recent = (this.hits.get(key) ?? []).filter((at) => at > since);
      this.hits.set(key, recent);
      return { recent, limit };
    });
    const full = windows.find(({ recent, limit }) => recent.length >= limit);
    if (full) {
      const retryAfter = Math.ceil((full.recent[0]! - since) / 1000);
      http.getResponse<Response>().setHeader('Retry-After', Math.max(1, retryAfter));
      throw new AppError('TOO_MANY_REQUESTS', 429);
    }
    for (const { recent } of windows) recent.push(now);
    return true;
  }

  /** Drops the addresses that went quiet, once per window. */
  private sweep(now: number, since: number): void {
    if (this.sweptAt > since) return;
    this.sweptAt = now;
    for (const [key, hits] of this.hits) {
      if (hits.every((at) => at <= since)) this.hits.delete(key);
    }
  }
}
