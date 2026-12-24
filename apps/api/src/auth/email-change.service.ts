import { Inject, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { PinoLogger } from 'nestjs-pino';
import { AppError } from '../common/app-error.js';
import { holdActiveAccount } from '../common/held-account.js';
import type { Tx } from '../common/ports/tx.js';
import { PrismaService } from '../database/prisma.service.js';
import { AuthService } from './auth.service.js';
import { ChallengeService } from './challenge.service.js';
import { KnownDevices } from './known-device.service.js';
import { SessionService } from './session.service.js';
import type { SessionContext } from './session.service.js';
import { SignInMail } from './sign-in-mail.js';

export const EMAIL_CHANGE_NOTICE = Symbol('EmailChangeNotice');

/** Tells the previous address that the account moved away from it. */
export interface EmailChangeNotice {
  notifyPrevious(tx: Tx, previousEmail: string): Promise<void>;
}

/** The email is the only credential, so both addresses are involved. */
@Injectable()
export class EmailChangeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthService,
    private readonly challenges: ChallengeService,
    private readonly sessions: SessionService,
    private readonly devices: KnownDevices,
    private readonly mail: SignInMail,
    private readonly logger: PinoLogger,
    @Inject(EMAIL_CHANGE_NOTICE) private readonly notice: EmailChangeNotice,
  ) {}

  /** Sends a code to the new address, whether or not somebody else uses it. */
  async request(request: Request, { userId }: SessionContext, newEmail: string): Promise<void> {
    const { email } = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    await this.auth.limitAccount(request, userId, email ?? userId);
    // Many accounts must not add up to more emails for one inbox. It is counted
    // apart from signing in, which nothing here may use up.
    const known = email !== null && (await this.devices.recognise(request, email)) !== null;
    const send = await this.mail.toNewAddress(request, newEmail, known ? email : null);
    await this.challenges.issue('EMAIL_CHANGE_CODE', newEmail, { userId, send });
  }

  /**
   * Moves the account once the new address is proven, and drops every other way
   * in: other sessions, pending codes and links, and the linked Google account.
   */
  async confirm(
    request: Request,
    session: SessionContext,
    code: string,
  ): Promise<{ email: string; token: string } | null> {
    const { userId, sessionId } = session;
    const { email: newEmail } = await this.challenges.redeemCode(
      request,
      'EMAIL_CHANGE_CODE',
      { userId },
      code,
    );

    const current = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    const device = await this.devices.recognise(request, current.email ?? userId);
    await this.prisma.$transaction(async (tx) => {
      await holdActiveAccount(tx, userId);
      const { email: previous } = await tx.user.findUniqueOrThrow({ where: { id: userId } });
      if (previous === newEmail) return;
      // Told only now: whoever typed the code reads that inbox.
      if (await tx.user.findUnique({ where: { email: newEmail }, select: { id: true } })) {
        throw new AppError('EMAIL_UNAVAILABLE', 409);
      }
      await tx.user.update({
        where: { id: userId },
        data: { email: newEmail, emailVerifiedAt: new Date(), googleSubject: null },
      });
      await this.sessions.revoke(userId, { except: sessionId }, tx);
      await tx.authChallenge.updateMany({
        where: {
          consumedAt: null,
          OR: [{ userId }, { email: { in: [newEmail, ...(previous ? [previous] : [])] } }],
        },
        data: { consumedAt: new Date() },
      });
      await this.devices.move(tx, device, previous, newEmail);
      if (previous) await this.notice.notifyPrevious(tx, previous);
    });

    this.logger.info({ userId }, 'Account email changed');
    return device && { email: newEmail, token: device.token };
  }
}
