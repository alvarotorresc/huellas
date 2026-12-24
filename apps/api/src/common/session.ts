// Routes that need an account:
//
//   @SignedIn()
//   @Get()
//   list(@CurrentUser() user: SessionUser) {}
import { createParamDecorator, Inject, Injectable, Optional, UseGuards } from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import { AppError } from './app-error.js';
import { SESSION_PORT } from './ports/session.port.js';
import type { SessionPort, SessionUser } from './ports/session.port.js';

type SignedInRequest = Request & { signedIn?: SessionUser };

@Injectable()
export class SessionGuard implements CanActivate {
  // Optional, so that without an implementation every such route stays closed.
  constructor(@Optional() @Inject(SESSION_PORT) private readonly sessions?: SessionPort) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<SignedInRequest>();
    const user = await this.sessions?.authenticate(request);
    if (!user) throw new AppError('UNAUTHORIZED', 401);

    request.signedIn = user;
    return true;
  }
}

/** Answers 401 to whoever has no session. */
export function SignedIn(): MethodDecorator & ClassDecorator {
  return UseGuards(SessionGuard);
}

/** The person behind the request, in a route marked with `@SignedIn()`. */
export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): SessionUser | undefined =>
    context.switchToHttp().getRequest<SignedInRequest>().signedIn,
);
