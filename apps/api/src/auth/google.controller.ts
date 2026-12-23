import { googleStartSchema } from '@huellas/shared';
import type { GoogleStart } from '@huellas/shared';
import { Controller, Get, Inject, Query, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { PinoLogger } from 'nestjs-pino';
import { z } from 'zod';
import { AppError } from '../common/app-error.js';
import { parseInput, ZodPipe } from '../common/validation.js';
import { LIMITS, RateLimitService } from '../rate-limit/index.js';
import { AUTH_CONFIG } from './config.js';
import type { AuthConfig } from './config.js';
import { GoogleService } from './google.service.js';
import { SignInService } from './sign-in.service.js';

/** What Google sends back, which may carry more than what is read here. */
const googleCallback = z.object({
  state: z.string().max(200),
  code: z.string().max(2048).optional(),
});

/** `__Host-`: a sibling subdomain cannot plant the flow of somebody else. */
const FLOW_COOKIE = '__Host-google-flow';
const COOKIE = {
  httpOnly: true,
  secure: true,
  // The return from Google is a top-level navigation, which `lax` lets through.
  sameSite: 'lax',
  path: '/',
} as const;

/** The two browser navigations of "Sign in with Google". */
@Controller('v1/auth/google')
export class GoogleController {
  constructor(
    private readonly google: GoogleService,
    private readonly signIns: SignInService,
    private readonly limiter: RateLimitService,
    private readonly logger: PinoLogger,
    @Inject(AUTH_CONFIG) private readonly config: AuthConfig,
  ) {}

  @Get()
  start(
    @Query(new ZodPipe(googleStartSchema)) query: GoogleStart,
    @Res() response: Response,
  ): void {
    const { returnTo, timeZone } = query;
    const { url, cookie } = this.google.start(returnTo, timeZone);
    response.cookie(FLOW_COOKIE, cookie, { ...COOKIE, maxAge: 10 * 60 * 1000 });
    response.setHeader('Cache-Control', 'no-store');
    response.redirect(303, url);
  }

  /** Always ends in the web application: with a session, or saying what went wrong. */
  @Get('callback')
  async callback(
    @Req() request: Request,
    @Query() query: unknown,
    @Res() response: Response,
  ): Promise<void> {
    response.clearCookie(FLOW_COOKIE, COOKIE);
    response.setHeader('Cache-Control', 'no-store');
    let path: string;
    try {
      path = await this.complete(request, response, query);
    } catch (error) {
      if (!(error instanceof AppError)) this.logger.error({ err: error }, 'Google sign-in broke');
      path = `/?authError=${error instanceof AppError ? error.code : 'INTERNAL_ERROR'}`;
    }
    response.redirect(303, `${this.config.webUrl}${path}`);
  }

  private async complete(request: Request, response: Response, query: unknown): Promise<string> {
    await this.limiter.enforce(request, this.limiter.forOrigin(request, LIMITS.googlePerOrigin));
    const { state, code } = parseInput(googleCallback, query);
    const cookies = request.cookies as Record<string, string> | undefined;
    const flow = this.google.resume(cookies?.[FLOW_COOKIE], state);
    // No code means the person said no on Google's screen.
    if (!code) return flow.returnTo;

    const identity = await this.google.identify(code, flow);
    await this.signIns.signInWithGoogle(request, response, identity, flow.timeZone);
    return flow.returnTo;
  }
}
