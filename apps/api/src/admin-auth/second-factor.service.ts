import { createHash, randomBytes } from 'node:crypto';
import { Inject, Injectable, Optional } from '@nestjs/common';
import { appConfig } from '@huellas/shared';
import type { Request } from 'express';
import { Secret, TOTP } from 'otpauth';
import { PinoLogger } from 'nestjs-pino';
import type { SessionContext } from '../auth/index.js';
import { AppError } from '../common/app-error.js';
import { CONTACT_CRYPTO } from '../common/ports/contact-crypto.port.js';
import type { ContactCrypto } from '../common/ports/contact-crypto.port.js';
import { PrismaService } from '../database/prisma.service.js';
import { LIMITS, RateLimitService } from '../rate-limit/index.js';

const RECOVERY_CODES = 10;
const PERIOD_SECONDS = 30;

const aad = (userId: string) => `admin_second_factors:${userId}:secret_ciphertext`;

const hashRecovery = (code: string) => createHash('sha256').update(code).digest('base64url');

/** Time-based codes, required of the administrator before anything under `admin`. */
@Injectable()
export class SecondFactorService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly limiter: RateLimitService,
    private readonly logger: PinoLogger,
    // Without the crypto module the secret cannot be kept, and only this stops working.
    @Optional() @Inject(CONTACT_CRYPTO) private readonly crypto?: ContactCrypto,
  ) {}

  /** The only time the secret and the recovery codes leave the server. */
  async enroll({
    userId,
  }: SessionContext): Promise<{ otpauthUri: string; recoveryCodes: string[] }> {
    const current = await this.prisma.adminSecondFactor.findUnique({ where: { userId } });
    if (current?.confirmedAt) throw new AppError('ALREADY_ENROLLED', 409);

    const secret = new Secret({ size: 20 });
    // Eighty bits each, typed in groups of four.
    const recoveryCodes = Array.from({ length: RECOVERY_CODES }, () =>
      randomBytes(10).toString('hex').match(/.{4}/g)!.join('-'),
    );
    const { data, keyVersion } = this.cipher().encrypt(secret.base32, aad(userId));
    const factor = {
      secretCiphertext: data,
      keyVersion,
      recoveryCodeHashes: recoveryCodes.map(hashRecovery),
    };
    await this.prisma.adminSecondFactor.upsert({
      where: { userId },
      create: { userId, ...factor },
      update: factor,
    });

    const totp = new TOTP({ issuer: appConfig.displayName, label: 'admin', secret });
    return { otpauthUri: totp.toString(), recoveryCodes };
  }

  /** Proves the authenticator works, which turns the second factor on. */
  async confirm(request: Request, session: SessionContext, code: string): Promise<void> {
    const factor = await this.factor(session.userId);
    if (factor.confirmedAt) throw new AppError('ALREADY_ENROLLED', 409);

    await this.attempt(request, session, () => this.checkTotp(session.userId, factor, code));
    await this.prisma.adminSecondFactor.update({
      where: { userId: session.userId },
      data: { confirmedAt: new Date() },
    });
    this.logger.info({ userId: session.userId }, 'Second factor enrolled');
  }

  /** Accepts the current code of the authenticator or a recovery code, once. */
  async verify(request: Request, session: SessionContext, code: string): Promise<void> {
    const factor = await this.factor(session.userId);
    if (!factor.confirmedAt) throw new AppError('INVALID_CODE', 400);

    await this.attempt(request, session, async () =>
      /^\d{6}$/.test(code)
        ? this.checkTotp(session.userId, factor, code)
        : this.spendRecovery(session.userId, code.toLowerCase()),
    );
  }

  private async attempt(
    request: Request,
    { userId, sessionId }: SessionContext,
    check: () => Promise<boolean>,
  ): Promise<void> {
    const checks = [{ rule: LIMITS.secondFactor, subject: userId }];
    await this.limiter.enforce(request, checks);
    if (!(await check())) {
      this.logger.warn({ userId }, 'Second factor rejected');
      throw new AppError('INVALID_CODE', 400);
    }
    await this.limiter.forget(checks[0]!);
    await this.prisma.deviceSession.update({
      where: { id: sessionId },
      data: { secondFactorAt: new Date() },
    });
  }

  private async checkTotp(
    userId: string,
    { secretCiphertext, keyVersion }: { secretCiphertext: Uint8Array; keyVersion: number },
    code: string,
  ): Promise<boolean> {
    const base32 = this.cipher().decrypt(secretCiphertext, keyVersion, aad(userId));
    const totp = new TOTP({ secret: Secret.fromBase32(base32) });
    const delta = totp.validate({ token: code, window: 1 });
    if (delta === null) return false;

    // A code stays valid for a while, so the step it belongs to is spent.
    const step = Math.floor(Date.now() / 1000 / PERIOD_SECONDS) + delta;
    const { count } = await this.prisma.idempotencyKey.createMany({
      data: [
        {
          scope: 'totp',
          key: `${userId}:${step}`,
          requestHash: '',
          expiresAt: new Date(Date.now() + 4 * PERIOD_SECONDS * 1000),
        },
      ],
      skipDuplicates: true,
    });
    return count === 1;
  }

  private async spendRecovery(userId: string, code: string): Promise<boolean> {
    const hash = hashRecovery(code);
    const spent = await this.prisma.$executeRaw`
      UPDATE admin_second_factors
      SET recovery_code_hashes = array_remove(recovery_code_hashes, ${hash})
      WHERE user_id = ${userId}::uuid AND ${hash} = ANY(recovery_code_hashes)`;
    return spent === 1;
  }

  private cipher(): ContactCrypto {
    if (!this.crypto) throw new AppError('SERVICE_UNAVAILABLE', 503);
    return this.crypto;
  }

  private async factor(userId: string) {
    const factor = await this.prisma.adminSecondFactor.findUnique({ where: { userId } });
    if (!factor) throw new AppError('INVALID_CODE', 400);
    return factor;
  }
}
