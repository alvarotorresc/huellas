import { Inject, Injectable } from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import { AppError } from '../common/app-error.js';
import { ENV } from '../config/env.js';
import type { Env } from '../config/env.js';
import { AUTH_CONFIG } from './config.js';
import type { AuthConfig } from './config.js';

/** `__Host-`: only this host can set it, so a subdomain cannot plant a session. */
export const SESSION_COOKIE = '__Host-session';

const SAFE_METHODS = ['GET', 'HEAD', 'OPTIONS'];

/** The token a client put in the request on purpose, which no other website can do. */
export function bearerToken(request: Request): string | undefined {
  return /^Bearer (\S+)$/.exec(request.headers.authorization ?? '')?.[1];
}

/**
 * Stops another website from writing with somebody's cookie. Browsers name the
 * origin of every write, so a named one must be ours, and a write that carries
 * the session cookie must name one.
 */
@Injectable()
export class OriginGuard implements CanActivate {
  private readonly trusted: Set<string>;

  constructor(@Inject(ENV) env: Env, @Inject(AUTH_CONFIG) config: AuthConfig) {
    this.trusted = new Set([...env.CORS_ORIGINS, config.webUrl, config.apiUrl]);
  }

  allows(request: Request): boolean {
    if (SAFE_METHODS.includes(request.method)) return true;

    const { origin } = request.headers;
    if (origin !== undefined) return this.trusted.has(origin);
    const cookies = request.cookies as Record<string, string> | undefined;
    return !cookies?.[SESSION_COOKIE] || bearerToken(request) !== undefined;
  }

  canActivate(context: ExecutionContext): boolean {
    if (!this.allows(context.switchToHttp().getRequest<Request>())) {
      throw new AppError('FORBIDDEN', 403);
    }
    return true;
  }
}
