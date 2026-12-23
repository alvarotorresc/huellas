import { randomUUID } from 'node:crypto';
import { Inject, Injectable, Optional } from '@nestjs/common';
import type { Request } from 'express';
import { PinoLogger } from 'nestjs-pino';
import { z } from 'zod';
import { AppError } from '../common/app-error.js';
import { NOTIFICATION_PORT } from '../common/ports/notification.port.js';
import type { NotificationPort } from '../common/ports/notification.port.js';
import { PrismaService } from '../database/prisma.service.js';
import type { AuthChallenge, AuthChallengeKind } from '../generated/prisma/client.js';
import { RateLimitService } from '../rate-limit/index.js';
import type { Rule } from '../rate-limit/index.js';
import { DerivedSecrets } from './challenge-secrets.js';
import { AUTH_CONFIG } from './config.js';
import type { AuthConfig } from './config.js';

export type CodeKind = Exclude<AuthChallengeKind, 'LOGIN_LINK'>;

/** Whose challenge it is: an email to sign in with, or an account that is signed in. */
export type Holder = { email: string } | { userId: string };

/** One-use codes and links sent by email. */
@Injectable()
export class ChallengeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly limiter: RateLimitService,
    private readonly secrets: DerivedSecrets,
    private readonly logger: PinoLogger,
    @Inject(AUTH_CONFIG) private readonly config: AuthConfig,
    @Optional() @Inject(NOTIFICATION_PORT) private readonly notifications?: NotificationPort,
  ) {}

  /**
   * Creates a challenge for `email`, the address it is sent to, and cancels the
   * previous ones. It never looks the address up, so it cannot tell, not even by
   * how long it takes, whether there is an account.
   */
  async issue(kind: AuthChallengeKind, email: string, userId?: string): Promise<void> {
    const id = randomUUID();
    const seconds = kind === 'LOGIN_LINK' ? this.config.linkSeconds : this.config.codeSeconds;
    const key = kind === 'LOGIN_LINK' ? 'LOGIN_LINK' : 'LOGIN_CODE';

    await this.prisma.$transaction(async (tx) => {
      // Two requests at once must not leave two live codes.
      await tx.$executeRaw`
        SELECT pg_advisory_xact_lock(hashtextextended(${`challenge:${kind}:${userId ?? email}`}, 0))`;
      await tx.authChallenge.updateMany({
        where: { kind, consumedAt: null, ...(userId ? { userId } : { email }) },
        data: { consumedAt: new Date() },
      });
      await tx.authChallenge.create({
        data: {
          id,
          kind,
          email,
          userId,
          ...(kind === 'EMAIL_CHANGE_CODE' && { newEmail: email }),
          secretHash: this.secrets.hash(id, this.secrets.secretFor({ id, kind })),
          expiresAt: new Date(Date.now() + seconds * 1000),
        },
      });
      await this.notifications?.notify(tx, {
        key,
        recipient: null,
        entity: { type: 'AUTH_CHALLENGE', id },
        occurrence: id,
      });
    });
    if (!this.notifications) this.logger.error('No notification port: the email was not queued');
  }

  /**
   * Checks a code and spends it. After too many wrong ones the holder and the
   * origin wait, whether or not there was a code to guess.
   */
  async redeemCode(
    request: Request,
    kind: CodeKind,
    holder: Holder,
    code: string,
  ): Promise<AuthChallenge> {
    const subject = `${kind}:${'email' in holder ? holder.email : holder.userId}`;
    const rule = (bucket: string, limit: number): Rule => ({
      bucket,
      limit,
      windowSeconds: this.config.lockSeconds,
    });
    const lock = rule('code-lock', 1);
    const locks = [{ rule: lock, subject }, ...this.limiter.forOrigin(request, lock)];
    const attempt = rule('code-attempt', this.config.attempts);
    const attempts = [{ rule: attempt, subject }, ...this.limiter.forOrigin(request, attempt)];

    const locked = () => {
      request.res?.setHeader('Retry-After', this.config.lockSeconds);
      return new AppError('TOO_MANY_ATTEMPTS', 429);
    };
    if (await this.limiter.isExhausted(locks)) throw locked();

    // The attempt is counted before looking, so parallel guesses cannot get past.
    const counted = await this.limiter.consume(attempts);
    if (!counted.ok) throw locked();

    const challenge = await this.prisma.authChallenge.findFirst({
      where: { kind, ...holder, consumedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: 'desc' },
    });
    // Counted on the code too, in case the wait is configured shorter than its life.
    const tried =
      challenge &&
      (await this.prisma.authChallenge.updateMany({
        where: { id: challenge.id, attempts: { lt: this.config.attempts } },
        data: { attempts: { increment: 1 } },
      }));
    const right =
      this.secrets.matches(challenge?.id ?? '', code, challenge?.secretHash ?? '') &&
      tried?.count === 1 &&
      (await this.spend(challenge!.id));

    if (!right) {
      this.logger.warn({ kind }, 'Sign-in code rejected');
      if (counted.remaining > 0) throw new AppError('INVALID_CODE', 400);
      await this.limiter.consume(locks);
      throw locked();
    }
    // A right code clears the holder's mistakes, not those of the origin.
    await this.limiter.forget({ rule: attempt, subject });
    await this.limiter.forget({ ids: counted.ids.slice(1) });
    return challenge!;
  }

  /** Spends a link token. Every way of failing looks the same. */
  async redeemLink(token: string): Promise<AuthChallenge> {
    const [id, mac] = token.split('.');
    const challenge =
      z.uuid().safeParse(id).success && mac
        ? await this.prisma.authChallenge.findFirst({ where: { id, kind: 'LOGIN_LINK' } })
        : null;
    if (
      !challenge ||
      !this.secrets.matches(challenge.id, token, challenge.secretHash) ||
      !(await this.spend(challenge.id))
    ) {
      throw new AppError('LINK_EXPIRED', 400);
    }
    return challenge;
  }

  /** Only one of two requests with the same secret gets `true`. */
  private async spend(id: string): Promise<boolean> {
    const { count } = await this.prisma.authChallenge.updateMany({
      where: { id, consumedAt: null, expiresAt: { gt: new Date() } },
      data: { consumedAt: new Date() },
    });
    return count === 1;
  }
}
