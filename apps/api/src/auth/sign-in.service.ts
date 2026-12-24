import { Injectable } from '@nestjs/common';
import { DEFAULT_LOCALE } from '@huellas/shared';
import type { Request, Response } from 'express';
import { PinoLogger } from 'nestjs-pino';
import { AppError } from '../common/app-error.js';
import { PrismaService } from '../database/prisma.service.js';
import type { DevicePlatform } from '../generated/prisma/client.js';
import { LIMITS, RateLimitService } from '../rate-limit/index.js';
import { KnownDevices } from './known-device.service.js';
import { MeView } from './me-view.js';
import type { Me } from './me-view.js';
import type { GoogleIdentity } from './google.service.js';
import { SessionService } from './session.service.js';

/** The system flag that stops new accounts. Existing ones keep working. */
export const SIGNUPS_PAUSED_FLAG = 'signups.paused';

export interface Device {
  platform: DevicePlatform;
  deviceLabel?: string;
  timeZone: string;
}

export interface SignIn {
  me: Me;
  /** Only for Android: the web receives a cookie that its scripts cannot read. */
  token?: string;
  /** Only for Android too: kept after signing out, and sent as `X-Known-Device`. */
  deviceKey?: string;
  isNewAccount: boolean;
}

/** What happens once somebody has proved that an email is theirs. */
@Injectable()
export class SignInService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sessions: SessionService,
    private readonly me: MeView,
    private readonly devices: KnownDevices,
    private readonly limiter: RateLimitService,
    private readonly logger: PinoLogger,
  ) {}

  async signIn(
    request: Request,
    response: Response,
    email: string,
    device: Device,
  ): Promise<SignIn> {
    const { userId, isNewAccount } = await this.findOrCreate(request, email);
    const known = await this.devices.recognise(request, email);
    // The account may have been deleted or moved to another address since the
    // proof was checked: the row is held while the session is made.
    const { token, deviceKey } = await this.prisma.$transaction(async (tx) => {
      const held = await tx.$queryRaw<unknown[]>`
        SELECT 1 FROM users
        WHERE id = ${userId}::uuid AND email = ${email} AND status = 'ACTIVE' FOR SHARE`;
      if (held.length === 0) throw new AppError('CONFLICT', 409);
      const session = await this.sessions.create(tx, {
        userId,
        ...device,
        userAgent: request.headers['user-agent'],
        locale: DEFAULT_LOCALE,
      });
      return { ...session, deviceKey: await this.devices.remember(tx, known, email) };
    });

    response.setHeader('Cache-Control', 'no-store');
    const web = device.platform === 'WEB';
    if (web) {
      this.sessions.setCookie(response, token);
      this.devices.setCookie(response, email, deviceKey);
    }
    return { me: await this.me.of(userId), ...(!web && { token, deviceKey }), isNewAccount };
  }

  /**
   * Signs in the account linked to a Google identity, or the one with its email,
   * which is then linked. The same rules on the web and in the app.
   */
  async signInWithGoogle(
    request: Request,
    response: Response,
    { subject, email }: GoogleIdentity,
    device: Device,
  ): Promise<SignIn> {
    const linked = await this.prisma.user.findFirst({
      where: { googleSubject: subject, status: 'ACTIVE' },
      select: { email: true },
    });
    if (!linked) {
      const holder = await this.prisma.user.findUnique({
        where: { email },
        select: { googleSubject: true },
      });
      // Same address, another Google account: the address may have changed hands.
      if (holder?.googleSubject) throw new AppError('INVALID_GOOGLE_TOKEN', 401);
    }
    const signedIn = await this.signIn(request, response, linked?.email ?? email, device);
    if (!linked) {
      await this.prisma.user.updateMany({
        where: { email, googleSubject: null },
        data: { googleSubject: subject },
      });
    }
    return signedIn;
  }

  private async findOrCreate(request: Request, email: string) {
    const existing = await this.prisma.user.findUnique({ where: { email }, select: { id: true } });
    if (existing) return { userId: existing.id, isNewAccount: false };

    // Said only here: by now the email is proven, so it gives nothing away.
    const paused = await this.prisma.systemFlag.findUnique({ where: { key: SIGNUPS_PAUSED_FLAG } });
    if (paused?.value === true) throw new AppError('SIGNUPS_PAUSED', 403);
    await this.limiter.enforce(request, this.limiter.forOrigin(request, LIMITS.signupPerOrigin));

    // Two proofs of the same email at once make one account.
    const { count } = await this.prisma.user.createMany({
      data: [{ email, emailVerifiedAt: new Date() }],
      skipDuplicates: true,
    });
    const { id } = await this.prisma.user.findUniqueOrThrow({
      where: { email },
      select: { id: true },
    });
    if (count === 1) this.logger.info({ userId: id }, 'Account created');
    return { userId: id, isNewAccount: count === 1 };
  }
}
