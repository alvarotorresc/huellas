import { createHash, createHmac, randomBytes } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { Request, Response } from 'express';
import { PinoLogger } from 'nestjs-pino';
import type { DevicePlatform, Prisma } from '../generated/prisma/client.js';
import type { SessionPort, SessionUser } from '../common/ports/session.port.js';
import type { Tx } from '../common/ports/tx.js';
import { PrismaService } from '../database/prisma.service.js';
import { appKey } from '../rate-limit/index.js';
import { AUTH_CONFIG } from './config.js';
import type { AuthConfig } from './config.js';
import { bearerToken, OriginGuard, SESSION_COOKIE } from './origin.guard.js';

const TOUCH_AFTER_MS = 60 * 60 * 1000;
const ROTATE_AFTER_SECONDS = 24 * 60 * 60;
/** A replaced token still works this long: requests in flight, or a lost answer. */
const GRACE_MS = 60 * 1000;

/** What the session port answers, with what only this side of it needs. */
export interface SessionContext extends SessionUser {
  isAdmin: boolean;
  platform: DevicePlatform;
  secondFactorAt: Date | null;
  token: string;
  /** Sent by the browser on its own, so writes also need a trusted origin. */
  viaCookie: boolean;
}

const WITH_USER = { user: { select: { status: true, isAdmin: true } } } as const;

export interface NewSession {
  userId: string;
  platform: DevicePlatform;
  deviceLabel?: string;
  userAgent?: string;
  timeZone: string;
  locale: string;
}

/**
 * An opaque token: the family of its session, a secret of its own and when it was
 * issued, all covered by the stored hash. The family stays through rotations, so
 * that an old token is still recognised as one of the session.
 */
function tokenOf(family: string, secret: string, issuedAt: number): string {
  return `${family}.${secret}.${Math.floor(issuedAt / 1000)}`;
}

function familyOf(token: string): string | undefined {
  return /^([\w-]{22})\.[\w-]{43}\.\d+$/.exec(token)?.[1];
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('base64url');
}

const BROWSERS: [RegExp, string][] = [
  [/Edg/, 'Edge'],
  [/OPR/, 'Opera'],
  [/Firefox|FxiOS/, 'Firefox'],
  [/Chrome|CriOS/, 'Chrome'],
  [/Safari/, 'Safari'],
];
const SYSTEMS: [RegExp, string][] = [
  [/Android/, 'Android'],
  [/iPhone|iPad/, 'iOS'],
  [/Windows/, 'Windows'],
  [/Mac OS X/, 'macOS'],
  [/Linux/, 'Linux'],
];

/** "Firefox · Linux": enough to recognise a device, without keeping the address. */
export function originLabel(userAgent: string | undefined): string | null {
  const find = (names: [RegExp, string][]) =>
    names.find(([pattern]) => pattern.test(userAgent ?? ''))?.[1];
  return [find(BROWSERS), find(SYSTEMS)].filter(Boolean).join(' · ') || null;
}

/** Every session that is still good for something. */
function live(userId: string): Prisma.DeviceSessionWhereInput {
  return { userId, status: 'ACTIVE', revokedAt: null, expiresAt: { gt: new Date() } };
}

@Injectable()
export class SessionService implements SessionPort {
  /** Several guards ask about the same request, which is looked up once. */
  private readonly seen = new WeakMap<Request, Promise<SessionContext | null>>();
  private readonly successorKey = appKey('session-successor');

  constructor(
    private readonly prisma: PrismaService,
    private readonly logger: PinoLogger,
    private readonly origins: OriginGuard,
    @Inject(AUTH_CONFIG) private readonly config: AuthConfig,
  ) {}

  /** Returns the token, which is not stored anywhere. */
  async create(tx: Tx, session: NewSession): Promise<{ id: string; token: string }> {
    const family = randomBytes(16).toString('base64url');
    const token = tokenOf(family, randomBytes(32).toString('base64url'), Date.now());
    const { id } = await tx.deviceSession.create({
      data: {
        userId: session.userId,
        platform: session.platform,
        deviceLabel: session.deviceLabel,
        originLabel: originLabel(session.userAgent),
        timeZone: session.timeZone,
        locale: session.locale,
        tokenHash: hashToken(token),
        tokenFamilyHash: hashToken(family),
        expiresAt: this.expiry(),
      },
      select: { id: true },
    });
    return { id, token };
  }

  /**
   * The session of a request, or `null`. Using it keeps it alive, so this may
   * also send the cookie again.
   */
  authenticate(request: Request): Promise<SessionContext | null> {
    let session = this.seen.get(request);
    if (!session) {
      session = this.lookUp(request);
      this.seen.set(request, session);
    }
    return session;
  }

  private async lookUp(request: Request): Promise<SessionContext | null> {
    if (!this.origins.allows(request)) return null;
    const bearer = bearerToken(request);
    const cookie = (request.cookies as Record<string, string> | undefined)?.[SESSION_COOKIE];
    const token = bearer ?? cookie;
    if (!token || token.length > 100) return null;

    const found = await this.find(token);
    if (!found) return null;
    const { session, replaced } = found;
    const now = new Date();
    if (
      session.status !== 'ACTIVE' ||
      session.revokedAt ||
      session.expiresAt <= now ||
      session.user.status !== 'ACTIVE'
    ) {
      return null;
    }
    request.res?.setHeader('Cache-Control', 'no-store');

    if (now.getTime() - session.lastUsedAt.getTime() > TOUCH_AFTER_MS) {
      await this.prisma.deviceSession.updateMany({
        where: { id: session.id, revokedAt: null },
        data: { lastUsedAt: now, expiresAt: this.expiry() },
      });
      // The browser already holds a newer cookie than a replaced one.
      if (!bearer && !replaced && request.res) this.setCookie(request.res, token);
    }

    return {
      sessionId: session.id,
      userId: session.userId,
      isAdmin: session.user.isAdmin,
      platform: session.platform,
      reauthenticatedAt: session.reauthenticatedAt,
      secondFactorAt: session.secondFactorAt,
      token,
      viaCookie: !bearer,
    };
  }

  /**
   * The session of a token. A token that was already replaced means two hold the
   * same session, and nobody can tell which is the owner: it ends, and the owner
   * signs in again.
   */
  private async find(token: string) {
    const tokenHash = hashToken(token);
    const current = await this.prisma.deviceSession.findUnique({
      where: { tokenHash },
      include: WITH_USER,
    });
    if (current) return { session: current, replaced: false };

    const family = familyOf(token);
    const session =
      family &&
      (await this.prisma.deviceSession.findUnique({
        where: { tokenFamilyHash: hashToken(family) },
        include: WITH_USER,
      }));
    if (!session) return null;
    const inGrace =
      session.previousTokenHash === tokenHash &&
      Date.now() - (session.rotatedAt?.getTime() ?? 0) < GRACE_MS;
    if (inGrace) return { session, replaced: true };

    if ((await this.revoke(session.userId, { id: session.id })) > 0) {
      this.logger.warn({ userId: session.userId }, 'A replaced session token was used again');
    }
    return null;
  }

  /**
   * A new token for the same session, at most once a day. It is computed from the
   * one it replaces, so asking twice gives the same answer.
   */
  async rotate({ sessionId, token }: SessionContext): Promise<string | undefined> {
    const issuedAt = Number(token.split('.')[2]);
    // A token without an age is never rotated.
    if (!(Date.now() / 1000 - issuedAt >= ROTATE_AFTER_SECONDS)) return undefined;

    const rotatedAt = new Date();
    const next = this.successor(token, rotatedAt);
    const previousTokenHash = hashToken(token);
    // Matching the old hash lets only one of two requests at once rotate.
    const { count } = await this.prisma.deviceSession.updateMany({
      where: { id: sessionId, tokenHash: previousTokenHash, revokedAt: null },
      data: {
        tokenHash: hashToken(next),
        previousTokenHash,
        rotatedAt,
        lastUsedAt: rotatedAt,
        expiresAt: this.expiry(),
      },
    });
    if (count === 1) return next;

    // Somebody with this same token was first: it gets what they got.
    const session = await this.prisma.deviceSession.findFirst({
      where: { id: sessionId, previousTokenHash, revokedAt: null },
    });
    if (!session?.rotatedAt) return undefined;
    const given = this.successor(token, session.rotatedAt);
    return hashToken(given) === session.tokenHash ? given : undefined;
  }

  private successor(token: string, at: Date): string {
    const secret = createHmac('sha256', this.successorKey).update(token).digest('base64url');
    return tokenOf(familyOf(token)!, secret, at.getTime());
  }

  list(userId: string) {
    return this.prisma.deviceSession.findMany({
      where: live(userId),
      select: { id: true, platform: true, deviceLabel: true, originLabel: true, lastUsedAt: true },
      orderBy: { lastUsedAt: 'desc' },
    });
  }

  /** Closes the matching sessions of a user on the server and stops their pushes. */
  async revoke(
    userId: string,
    which: { id: string } | { except: string },
    tx: Tx = this.prisma,
  ): Promise<number> {
    const { count } = await tx.deviceSession.updateMany({
      where: { ...live(userId), id: 'id' in which ? which.id : { not: which.except } },
      data: {
        status: 'EXPIRED',
        revokedAt: new Date(),
        pushChannel: 'NONE',
        pushCredential: null as unknown as Prisma.NullableJsonNullValueInput,
      },
    });
    if (count > 0) this.logger.info({ userId, sessions: count }, 'Sessions closed');
    return count;
  }

  async markReauthenticated(sessionId: string): Promise<void> {
    // The session may be gone by now, with its account.
    await this.prisma.deviceSession.updateMany({
      where: { id: sessionId },
      data: { reauthenticatedAt: new Date() },
    });
  }

  setCookie(response: Response, token: string): void {
    response.cookie(SESSION_COOKIE, token, {
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      path: '/',
      maxAge: this.config.sessionSeconds * 1000,
    });
  }

  clearCookie(response: Response): void {
    response.clearCookie(SESSION_COOKIE, { httpOnly: true, secure: true, path: '/' });
  }

  private expiry(): Date {
    return new Date(Date.now() + this.config.sessionSeconds * 1000);
  }
}
