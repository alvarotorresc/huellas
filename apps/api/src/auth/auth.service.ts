import { Injectable } from '@nestjs/common';
import type { SignIn } from '@huellas/shared';
import type { Request, Response } from 'express';
import { AppError } from '../common/app-error.js';
import { CaptchaService } from '../captcha/index.js';
import { PrismaService } from '../database/prisma.service.js';
import { LIMITS, RateLimitService } from '../rate-limit/index.js';
import { ChallengeService } from './challenge.service.js';
import { KnownDevices } from './known-device.service.js';
import { SessionService } from './session.service.js';
import type { SessionContext } from './session.service.js';
import { SignInMail } from './sign-in-mail.js';
import { SignInService } from './sign-in.service.js';
import type { Device } from './sign-in.service.js';

/** Sign-in by email code or link, and proving the email again. */
@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly challenges: ChallengeService,
    private readonly sessions: SessionService,
    private readonly signIns: SignInService,
    private readonly devices: KnownDevices,
    private readonly mail: SignInMail,
    private readonly limiter: RateLimitService,
    private readonly captcha: CaptchaService,
  ) {}

  /** Returns the identifier of the request, which typing the code asks for. */
  async requestSignIn(
    request: Request,
    kind: 'LOGIN_CODE' | 'LOGIN_LINK',
    email: string,
    captcha: string | undefined,
  ): Promise<string> {
    const device = await this.devices.recognise(request, email);
    if (device) {
      await this.limiter.enforce(request, [{ rule: LIMITS.codePerDevice, subject: device.id }]);
      const known = kind === 'LOGIN_CODE' ? 'code' : 'link';
      const send = await this.mail.toKnownDevice(request, known, email);
      return this.challenges.issue(kind, email, { send });
    }

    await this.askCaptcha(request, captcha);
    await this.limiter.enforce(request, [
      ...this.limiter.forOrigin(request, LIMITS.codePerOrigin),
      ...this.limiter
        .forOrigin(request, LIMITS.codePerEmailAndOrigin)
        .map((check) => ({ ...check, subject: `${email} ${check.subject}` })),
    ]);
    const send = await this.mail.toStranger(
      request,
      kind === 'LOGIN_CODE' ? 'code' : 'link',
      email,
    );
    return this.challenges.issue(kind, email, { send });
  }

  async verifyCode(
    request: Request,
    response: Response,
    { email, code, requestId }: { email: string; code: string; requestId: string },
    device: Device,
  ): Promise<SignIn> {
    await this.challenges.redeemCode(request, 'LOGIN_CODE', { email, requestId }, code);
    await this.cancelSignIns(email);
    return this.signIns.signIn(request, response, email, device);
  }

  /** Whose a link is, so that a screen can say it before using it. */
  async viewLink(token: string): Promise<{ email: string }> {
    const { email } = await this.challenges.peekLink(token);
    return { email };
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
    await this.limitAccount(request, userId, email);
    // Its own address: on a device that signed in before, out of the part kept for them.
    const send = (await this.devices.recognise(request, email))
      ? await this.mail.toKnownDevice(request, 'reauth', email)
      : await this.mail.toStranger(request, 'reauth', email);
    await this.challenges.issue('REAUTH_CODE', email, { userId, send });
  }

  async verifyReauth(request: Request, session: SessionContext, code: string): Promise<void> {
    await this.challenges.redeemCode(request, 'REAUTH_CODE', { userId: session.userId }, code);
    await this.sessions.markReauthenticated(session.sessionId);
  }

  /**
   * What an account may send, and its origin too unless the device is one that
   * signed in before. All or nothing: a refusal spends nothing.
   */
  async limitAccount(request: Request, userId: string, email: string): Promise<void> {
    const known = await this.devices.recognise(request, email);
    await this.limiter.enforce(request, [
      { rule: LIMITS.codePerAccount, subject: userId },
      ...(known ? [] : this.limiter.forOrigin(request, LIMITS.codePerOrigin)),
    ]);
  }

  /**
   * A captcha for an origin that has made an account today or asked for several
   * emails this hour. Never by whether the email has an account.
   */
  private async askCaptcha(request: Request, solution: string | undefined): Promise<void> {
    const signups = this.limiter.forOrigin(request, { ...LIMITS.signupPerOrigin, limit: 1 });
    const emails = this.limiter.forOrigin(request, LIMITS.codeWithoutCaptcha);
    if ((await this.limiter.isExhausted(signups)) || (await this.limiter.isExhausted(emails))) {
      await this.captcha.assert(solution);
    }
  }

  /** Signing in one way cancels the codes and links still waiting. */
  private async cancelSignIns(email: string): Promise<void> {
    await this.prisma.authChallenge.updateMany({
      where: { email, kind: { in: ['LOGIN_CODE', 'LOGIN_LINK'] }, consumedAt: null },
      data: { consumedAt: new Date() },
    });
  }
}
