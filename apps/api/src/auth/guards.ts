import { applyDecorators, Injectable, UseGuards } from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import { AppError } from '../common/app-error.js';
import { SignedIn } from '../common/session.js';
import { SessionService } from './session.service.js';

const REAUTH_MS = 10 * 60 * 1000;
/** How long a passed second factor counts. */
export const SECOND_FACTOR_MS = 12 * 60 * 60 * 1000;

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

@Injectable()
export class AdminIdentityGuard implements CanActivate {
  constructor(private readonly sessions: SessionService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const session = await this.sessions.authenticate(context.switchToHttp().getRequest<Request>());
    const passedAt = session?.secondFactorAt?.getTime() ?? 0;
    if (session?.isAdmin && Date.now() - passedAt >= SECOND_FACTOR_MS) {
      throw new AppError('SECOND_FACTOR_REQUIRED', 401);
    }
    return true;
  }
}

/**
 * For what would hand the administration to somebody else, or leave it empty: from
 * the administrator it also takes the second factor. Reading their email is not
 * enough.
 */
export function RequireSecondFactorFromAdmin(): MethodDecorator & ClassDecorator {
  return applyDecorators(SignedIn(), UseGuards(AdminIdentityGuard));
}

/** A session whose owner proved their email again in the last ten minutes. */
export function RequireReauth(): MethodDecorator & ClassDecorator {
  return applyDecorators(SignedIn(), UseGuards(ReauthGuard));
}
