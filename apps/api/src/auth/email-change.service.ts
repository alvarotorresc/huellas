import { Inject, Injectable, Optional } from '@nestjs/common';
import type { Request } from 'express';
import { PinoLogger } from 'nestjs-pino';
import { AppError } from '../common/app-error.js';
import type { Tx } from '../common/ports/tx.js';
import { PrismaService } from '../database/prisma.service.js';
import { LIMITS, RateLimitService } from '../rate-limit/index.js';
import { AuthService } from './auth.service.js';
import { ChallengeService } from './challenge.service.js';
import { SessionService } from './session.service.js';
import type { SessionContext } from './session.service.js';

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
    private readonly limiter: RateLimitService,
    private readonly logger: PinoLogger,
    @Optional() @Inject(EMAIL_CHANGE_NOTICE) private readonly notice?: EmailChangeNotice,
  ) {}

  /** Sends a code to the new address, whether or not somebody else uses it. */
  async request(request: Request, { userId }: SessionContext, newEmail: string): Promise<void> {
    // Also by address: many accounts must not add up to more emails, or more codes
    // to guess, for one inbox.
    await this.limiter.enforce(request, [{ rule: LIMITS.codePerEmail, subject: newEmail }]);
    await this.auth.limitCodes(request, { rule: LIMITS.codePerAccount, subject: userId });
    await this.challenges.issue('EMAIL_CHANGE_CODE', newEmail, userId);
  }

  /**
   * Moves the account once the new address is proven, and drops every other way
   * in: other sessions, pending codes and links, and the linked Google account.
   */
  async confirm(request: Request, session: SessionContext, code: string): Promise<void> {
    const { userId, sessionId } = session;
    const { email: newEmail } = await this.challenges.redeemCode(
      request,
      'EMAIL_CHANGE_CODE',
      { userId },
      code,
    );

    await this.prisma.$transaction(async (tx) => {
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
      if (previous) await this.notice?.notifyPrevious(tx, previous);
    });

    this.logger.info({ userId }, 'Account email changed');
    if (!this.notice) this.logger.error({ userId }, 'No mailer: the previous address was not told');
  }
}
