import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { PinoLogger } from 'nestjs-pino';
import { z } from 'zod';
import { AppError } from '../common/app-error.js';
import { holdActiveAccount } from '../common/held-account.js';
import { NOTIFICATION_PORT } from '../common/ports/notification.port.js';
import type { NotificationPort } from '../common/ports/notification.port.js';
import type { Tx } from '../common/ports/tx.js';
import { PrismaService } from '../database/prisma.service.js';
import type { AuthChallenge, AuthChallengeKind, Prisma } from '../generated/prisma/client.js';
import { LIMITS, RateLimitService } from '../rate-limit/index.js';
import type { Check, Rule } from '../rate-limit/index.js';
import { DerivedSecrets } from './challenge-secrets.js';
import { AUTH_CONFIG } from './config.js';
import type { AuthConfig } from './config.js';
import { KnownDevices } from './known-device.service.js';
import type { KnownDevice } from './known-device.service.js';
import { SignInMail } from './sign-in-mail.js';

export type CodeKind = Exclude<AuthChallengeKind, 'LOGIN_LINK'>;

/**
 * Whose challenge it is: the request somebody made for an email, or an account
 * that is signed in.
 */
export type Holder = { email: string; requestId: string } | { userId: string };

/** A code is repeated to new requests no longer than this. */
const CODE_REPEATED_SECONDS = 60 * 60;
/** How far back the code that is in an inbox is looked for when none is sent. */
const CODE_IN_INBOX_SECONDS = 24 * 60 * 60;

/** One-use codes and links sent by email. */
@Injectable()
export class ChallengeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly limiter: RateLimitService,
    private readonly secrets: DerivedSecrets,
    private readonly devices: KnownDevices,
    private readonly mail: SignInMail,
    private readonly logger: PinoLogger,
    @Inject(AUTH_CONFIG) private readonly config: AuthConfig,
    @Inject(NOTIFICATION_PORT) private readonly notifications: NotificationPort,
  ) {}

  /**
   * Creates a challenge for `email`, the address it is sent to, and returns its
   * identifier. It never looks the address up, so it cannot tell, not even by
   * how long it takes, whether there is an account.
   *
   * While a code lives, asking again gives the same one: what somebody else asks
   * for never cancels what its owner is typing. With `send` off the challenge is
   * made and no email leaves, and the code is the one already in the inbox.
   * Whatever purges old challenges has to keep them a day for that.
   */
  async issue(
    kind: AuthChallengeKind,
    email: string,
    { userId, send = true }: { userId?: string; send?: boolean } = {},
  ): Promise<string> {
    const id = randomUUID();
    const seconds = kind === 'LOGIN_LINK' ? this.config.linkSeconds : this.config.codeSeconds;
    const key = kind === 'LOGIN_LINK' ? 'LOGIN_LINK' : 'LOGIN_CODE';

    await this.prisma.$transaction(async (tx) => {
      if (userId) await holdActiveAccount(tx, userId);
      // Two requests at once must not end up with two different codes.
      await tx.$executeRaw`
        SELECT pg_advisory_xact_lock(hashtextextended(${`challenge:${kind}:${userId ?? email}`}, 0))`;
      const codeSeed = (await this.repeatedSeed(tx, { kind, email, userId }, send)) ?? id;
      // An account waits for one address at a time, the last one it named.
      if (userId) {
        await tx.authChallenge.updateMany({
          where: { kind, userId, consumedAt: null },
          data: { consumedAt: new Date() },
        });
      }
      await tx.authChallenge.create({
        data: {
          id,
          kind,
          email,
          userId,
          ...(kind === 'EMAIL_CHANGE_CODE' && { newEmail: email }),
          codeSeed,
          secretHash: this.secrets.hash(id, this.secrets.secretFor({ id, kind, codeSeed })),
          createdAt: new Date(),
          expiresAt: new Date(Date.now() + seconds * 1000),
        },
      });
      if (!send) return;
      await this.notifications.notify(tx, {
        key,
        recipient: null,
        entity: { type: 'AUTH_CHALLENGE', id },
        occurrence: id,
      });
    });
    return id;
  }

  /**
   * Checks a code and spends it. Guesses are limited for each request, for each
   * origin and, from devices that never signed in to it, for each address a day.
   */
  async redeemCode(
    request: Request,
    kind: CodeKind,
    holder: Holder,
    code: string,
  ): Promise<AuthChallenge> {
    const challenge = await this.prisma.authChallenge.findFirst({
      where: {
        kind,
        ...('email' in holder
          ? { id: holder.requestId, email: holder.email }
          : { userId: holder.userId }),
        consumedAt: null,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: 'desc' },
    });
    const inbox = 'email' in holder ? holder.email : (challenge?.email ?? holder.userId);
    const device = await this.devices.recognise(request, inbox);
    const attempt = await this.count(request, {
      kind,
      inbox,
      device,
      signedIn: 'userId' in holder,
      comparable: challenge !== null,
    });

    // Counted on the request too, however many origins the guesses come from.
    const tried =
      challenge &&
      (await this.prisma.authChallenge.updateMany({
        where: { id: challenge.id, attempts: { lt: this.config.attempts } },
        data: { attempts: { increment: 1 } },
      }));
    const right =
      this.secrets.matches(challenge?.id ?? '', code, challenge?.secretHash ?? '') &&
      tried?.count === 1 &&
      (await this.spend(challenge!.id, { expiresAt: { gt: new Date() } }));

    if (!right) {
      this.logger.warn({ kind }, 'Sign-in code rejected');
      if (attempt.warnOwner && kind !== 'EMAIL_CHANGE_CODE') await this.warn(request, inbox);
      if (attempt.locks.length === 0) throw new AppError('INVALID_CODE', 400);
      await this.limiter.consume(attempt.locks);
      throw this.locked(request, this.config.lockSeconds);
    }
    // A right code clears the holder's mistakes, and is not one for anybody.
    await this.limiter.forget(attempt.holder);
    await this.limiter.forget({ ids: attempt.ids });
    return challenge!;
  }

  /**
   * Spends a link token. Every way of failing looks the same. The link in an email
   * with a code outlives the code, and lives longer than the hour it takes for
   * another email to leave: an inbox somebody keeps asking for always holds one
   * that works.
   */
  async redeemLink(token: string): Promise<AuthChallenge> {
    const challenge = await this.linkOf(token);
    if (!(await this.spend(challenge.id, this.liveLink()))) {
      throw new AppError('LINK_EXPIRED', 400);
    }
    return challenge;
  }

  /** The challenge of a link that would still work, which stays unspent. */
  async peekLink(token: string): Promise<AuthChallenge> {
    const { id } = await this.linkOf(token);
    const live = await this.prisma.authChallenge.findFirst({
      where: { id, consumedAt: null, ...this.liveLink() },
    });
    if (!live) throw new AppError('LINK_EXPIRED', 400);
    return live;
  }

  private async linkOf(token: string): Promise<AuthChallenge> {
    const [id, mac] = token.split('.');
    const challenge =
      z.uuid().safeParse(id).success && mac
        ? await this.prisma.authChallenge.findFirst({
            // The email with a code carries a link of the same challenge.
            where: { id, kind: { in: ['LOGIN_LINK', 'LOGIN_CODE'] } },
          })
        : null;
    const expected = challenge && this.secrets.secretFor({ id: challenge.id, kind: 'LOGIN_LINK' });
    if (
      !challenge ||
      !this.secrets.matches(challenge.id, token, this.secrets.hash(challenge.id, expected!))
    ) {
      throw new AppError('LINK_EXPIRED', 400);
    }
    return challenge;
  }

  private liveLink(): Prisma.AuthChallengeWhereInput {
    return { createdAt: { gt: new Date(Date.now() - this.config.linkSeconds * 1000) } };
  }

  /**
   * Counts an attempt before looking at it, so parallel guesses cannot get past,
   * or refuses it. Says what to lock if it turns out wrong.
   */
  private async count(
    request: Request,
    {
      kind,
      inbox,
      device,
      signedIn,
      comparable,
    }: {
      kind: CodeKind;
      inbox: string;
      device: KnownDevice | null;
      signedIn: boolean;
      comparable: boolean;
    },
  ) {
    const within = (rule: Rule, limit = rule.limit): Rule => ({
      ...rule,
      limit,
      windowSeconds: this.config.lockSeconds,
    });
    const origins = device
      ? []
      : this.limiter.forOrigin(request, within(LIMITS.codeAttemptPerOrigin));
    // A known device waits for itself. A signed-in account waits wherever it is
    // asked from, and anybody else for the origin they type from.
    let holders: string[];
    if (device) holders = [`device:${device.id}`];
    else if (signedIn) holders = ['account'];
    else holders = this.limiter.ownSubjects(request);
    const own = holders.map((from) => ({
      rule: within(LIMITS.codeAttempt, this.config.attempts),
      subject: `${kind} ${inbox} ${from}`,
    }));
    const lockOf = ({ rule, subject }: Check): Check => ({
      rule: within({ ...rule, bucket: `${rule.bucket}-lock` }, 1),
      subject,
    });
    if (await this.limiter.isExhausted([...own, ...origins].map(lockOf))) {
      throw this.locked(request, this.config.lockSeconds);
    }

    // Only a code that can be compared counts against the day.
    const day = device ? LIMITS.wrongCodesWithKnownDevice : LIMITS.wrongCodes;
    const checks = [...own, ...origins, ...(comparable ? [{ rule: day, subject: inbox }] : [])];
    const counted = await this.limiter.consume(checks);
    if (!counted.ok) {
      const wait = counted.bucket === day.bucket ? counted.retryAfterSeconds : null;
      throw this.locked(request, wait ?? this.config.lockSeconds);
    }

    const waiting = own.length + origins.length;
    return {
      holder: own[0]!,
      ids: counted.ids,
      locks: checks
        .slice(0, waiting)
        .filter((_, index) => counted.left[index] === 0)
        .map(lockOf),
      /** Half of what strangers may get wrong in a day is gone. */
      warnOwner: comparable && day.limit - counted.left[waiting]! === LIMITS.wrongCodes.limit / 2,
    };
  }

  /**
   * Sends the owner a link, which no number of wrong codes can block. It counts
   * as an email caused by whoever typed them.
   */
  private async warn(request: Request, email: string): Promise<void> {
    const once = [{ rule: LIMITS.wrongCodesBeforeWarning, subject: email }];
    if (!(await this.limiter.consume(once)).ok) return;
    const send = await this.mail.toStranger(request, 'warning', email);
    await this.issue('LOGIN_LINK', email, { send });
  }

  private locked(request: Request, seconds: number): AppError {
    request.res?.setHeader('Retry-After', seconds);
    return new AppError('TOO_MANY_ATTEMPTS', 429);
  }

  /**
   * The seed to repeat, if any. With an email leaving, that of a live code still
   * young. Without one, that of the code already in the inbox, live or not, since
   * it is the only one its owner can read.
   */
  private async repeatedSeed(
    tx: Tx,
    where: { kind: AuthChallengeKind; email: string; userId?: string },
    send: boolean,
  ): Promise<string | null> {
    const ago = (seconds: number) => ({ gt: new Date(Date.now() - seconds * 1000) });
    const last = await tx.authChallenge.findFirst({
      where: {
        ...where,
        consumedAt: null,
        ...(send ? { expiresAt: ago(0) } : { createdAt: ago(CODE_IN_INBOX_SECONDS) }),
      },
      orderBy: { createdAt: 'desc' },
      select: { codeSeed: true },
    });
    if (!last?.codeSeed || !send) return last?.codeSeed ?? null;
    const young = await tx.authChallenge.count({
      where: { id: last.codeSeed, createdAt: ago(CODE_REPEATED_SECONDS) },
    });
    return young ? last.codeSeed : null;
  }

  /** Only one of two requests with the same secret gets `true`. */
  private async spend(id: string, alive: Prisma.AuthChallengeWhereInput): Promise<boolean> {
    const { count } = await this.prisma.authChallenge.updateMany({
      where: { id, consumedAt: null, ...alive },
      data: { consumedAt: new Date() },
    });
    return count === 1;
  }
}
