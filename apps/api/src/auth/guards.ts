import { applyDecorators, Injectable, UseGuards } from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import { AppError } from '../common/app-error.js';
import { SignedIn } from '../common/session.js';
import { SessionService } from './session.service.js';

const REAUTH_MS = 10 * 60 * 1000;

@Injectable()
export class ReauthGuard implements CanActivate {
  constructor(private readonly sessions: SessionService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const session = await this.sessions.authenticate(context.switchToHttp().getRequest<Request>());
    const at = session?.reauthenticatedAt?.getTime() ?? 0;
    if (Date.now() - at >= REAUTH_MS) throw new AppError('REAUTH_REQUIRED', 401);
    return true;
  }
}

/** A session whose owner proved their email again in the last ten minutes. */
export function RequireReauth(): MethodDecorator & ClassDecorator {
  return applyDecorators(SignedIn(), UseGuards(ReauthGuard));
}
