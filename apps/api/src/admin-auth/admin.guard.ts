import { Injectable, SetMetadata } from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import { PATH_METADATA } from '@nestjs/common/constants.js';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { SessionService } from '../auth/index.js';
import { AppError } from '../common/app-error.js';

const SECOND_FACTOR_MS = 12 * 60 * 60 * 1000;
const BEFORE_SECOND_FACTOR = 'beforeSecondFactor';

/** For the routes that set up and pass the second factor itself. */
export const BeforeSecondFactor = () => SetMetadata(BEFORE_SECOND_FACTOR, true);

/**
 * Guards every route with an `admin` segment in its path, so a new one cannot be
 * left open by forgetting a decorator. To anybody else they do not exist.
 */
@Injectable()
export class AdminGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: SessionService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    // The declared paths, not the requested one, which can be spelt many ways.
    const declared = [context.getClass(), context.getHandler()].flatMap((target) =>
      [Reflect.getMetadata(PATH_METADATA, target) as string | string[]].flat(),
    );
    if (!declared.some((path) => path?.toLowerCase().split('/').includes('admin'))) return true;

    const session = await this.sessions.authenticate(context.switchToHttp().getRequest<Request>());
    if (!session?.isAdmin) throw new AppError('NOT_FOUND', 404);

    if (this.reflector.get<boolean>(BEFORE_SECOND_FACTOR, context.getHandler())) return true;
    const passedAt = session.secondFactorAt?.getTime() ?? 0;
    if (Date.now() - passedAt >= SECOND_FACTOR_MS) {
      throw new AppError('SECOND_FACTOR_REQUIRED', 401);
    }
    return true;
  }
}
