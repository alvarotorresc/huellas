import { createHash, randomBytes } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { Request, Response } from 'express';
import { PinoLogger } from 'nestjs-pino';
import type { DevicePlatform, Prisma } from '../generated/prisma/client.js';
import type { SessionPort, SessionUser } from '../common/ports/session.port.js';
import type { Tx } from '../common/ports/tx.js';
import { PrismaService } from '../database/prisma.service.js';
import { AUTH_CONFIG } from './config.js';
import type { AuthConfig } from './config.js';
import { bearerToken, OriginGuard, SESSION_COOKIE } from './origin.guard.js';

const TOUCH_AFTER_MS = 60 * 60 * 1000;
const ROTATE_AFTER_SECONDS = 24 * 60 * 60;

/** What the session port answers, with what only this side of it needs. */
export interface SessionContext extends SessionUser {
  isAdmin: boolean;
  platform: DevicePlatform;
  secondFactorAt: Date | null;
  token: string;
  /** Sent by the browser on its own, so writes also need a trusted origin. */
  viaCookie: boolean;
}

export interface NewSession {
  userId: string;
  platform: DevicePlatform;
  deviceLabel?: string;
  userAgent?: string;
  timeZone: string;
  locale: string;
}

/** An opaque token. It carries when it was issued, which the stored hash also covers. */
function newToken(): string {
  return `${randomBytes(32).toString('base64url')}.${Math.floor(Date.now() / 1000)}`;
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

  constructor(
    private readonly prisma: PrismaService,
    private readonly logger: PinoLogger,
    private readonly origins: OriginGuard,
    @Inject(AUTH_CONFIG) private readonly config: AuthConfig,
  ) {}

  /** Returns the token, which is not stored anywhere. */
  async create(tx: Tx, session: NewSession): Promise<{ id: string; token: string }> {
    const token = newToken();
    const { id } = await tx.deviceSession.create({
      data: {
        userId: session.userId,
        platform: session.platform,
        deviceLabel: session.deviceLabel,
        originLabel: originLabel(session.userAgent),
        timeZone: session.timeZone,
        locale: session.locale,
        tokenHash: hashToken(token),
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

    const session = await this.prisma.deviceSession.findUnique({
      where: { tokenHash: hashToken(token) },
      include: { user: { select: { status: true, isAdmin: true } } },
    });
    const now = new Date();
    if (
      !session ||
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
      if (!bearer && request.res) this.setCookie(request.res, token);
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

  /** A new token for the same session, at most once a day. The old one stops working. */
  async rotate({ sessionId, token }: SessionContext): Promise<string | undefined> {
    const issuedAt = Number(token.split('.')[1]);
    if (Date.now() / 1000 - issuedAt < ROTATE_AFTER_SECONDS) return undefined;

    const next = newToken();
    // Matching the old hash lets only one of two requests at once rotate.
    const { count } = await this.prisma.deviceSession.updateMany({
      where: { id: sessionId, tokenHash: hashToken(token), revokedAt: null },
      data: { tokenHash: hashToken(next), lastUsedAt: new Date(), expiresAt: this.expiry() },
    });
    return count === 1 ? next : undefined;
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
    await this.prisma.deviceSession.update({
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
