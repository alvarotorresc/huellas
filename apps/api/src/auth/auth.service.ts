import { Injectable } from '@nestjs/common';
import type { Request, Response } from 'express';
import { AppError } from '../common/app-error.js';
import { CaptchaService } from '../captcha/index.js';
import { PrismaService } from '../database/prisma.service.js';
import { LIMITS, RateLimitService } from '../rate-limit/index.js';
import { ChallengeService } from './challenge.service.js';
import { SessionService } from './session.service.js';
import type { SessionContext } from './session.service.js';
import { SignInService } from './sign-in.service.js';
import type { Device, SignIn } from './sign-in.service.js';

/** Sign-in by email code or link, and proving the email again. */
@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly challenges: ChallengeService,
    private readonly sessions: SessionService,
    private readonly signIns: SignInService,
    private readonly limiter: RateLimitService,
    private readonly captcha: CaptchaService,
  ) {}

  async requestSignIn(
    request: Request,
    kind: 'LOGIN_CODE' | 'LOGIN_LINK',
    email: string,
    captcha: string | undefined,
  ): Promise<void> {
    // Asked by what the origin has done, never by whether the email has an account.
    const signups = this.limiter.forOrigin(request, { ...LIMITS.signupPerOrigin, limit: 1 });
    if (await this.limiter.isExhausted(signups)) await this.captcha.assert(captcha);

    await this.limitCodes(request, { rule: LIMITS.codePerEmail, subject: email });
    await this.challenges.issue(kind, email);
  }

  async verifyCode(
    request: Request,
    response: Response,
    email: string,
    code: string,
    device: Device,
  ): Promise<SignIn> {
    await this.challenges.redeemCode(request, 'LOGIN_CODE', { email }, code);
    await this.cancelSignIns(email);
    return this.signIns.signIn(request, response, email, device);
  }

  async exchangeLink(
    request: Request,
    response: Response,
    token: string,
    device: Device,
  ): Promise<SignIn> {
    const { email } = await this.challenges.redeemLink(token);
    await this.cancelSignIns(email);
    return this.signIns.signIn(request, response, email, device);
  }

  async requestReauth(request: Request, { userId }: SessionContext): Promise<void> {
    const { email } = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (!email) throw new AppError('CONFLICT', 409);
    await this.limitCodes(request, { rule: LIMITS.codePerAccount, subject: userId });
    await this.challenges.issue('REAUTH_CODE', email, userId);
  }

  async verifyReauth(request: Request, session: SessionContext, code: string): Promise<void> {
    await this.challenges.redeemCode(request, 'REAUTH_CODE', { userId: session.userId }, code);
    await this.sessions.markReauthenticated(session.sessionId);
  }

  /** Every code and link costs an email, so each origin and each address has a ration. */
  async limitCodes(
    request: Request,
    target: { rule: typeof LIMITS.codePerEmail; subject: string },
  ): Promise<void> {
    await this.limiter.enforce(request, [
      target,
      ...this.limiter.forOrigin(request, LIMITS.codePerOrigin),
    ]);
  }

  /** Signing in one way cancels the codes and links still waiting. */
  private async cancelSignIns(email: string): Promise<void> {
    await this.prisma.authChallenge.updateMany({
      where: { email, kind: { in: ['LOGIN_CODE', 'LOGIN_LINK'] }, consumedAt: null },
      data: { consumedAt: new Date() },
    });
  }
}
