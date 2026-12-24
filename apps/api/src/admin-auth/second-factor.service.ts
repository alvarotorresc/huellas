import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { appConfig } from '@huellas/shared';
import type { Request } from 'express';
import { Secret, TOTP } from 'otpauth';
import { PinoLogger } from 'nestjs-pino';
import { AuditService } from '../audit/index.js';
import type { SessionContext } from '../auth/index.js';
import { AppError } from '../common/app-error.js';
import { holdActiveAccount } from '../common/held-account.js';
import { CONTACT_CRYPTO } from '../common/ports/contact-crypto.port.js';
import type { ContactCrypto } from '../common/ports/contact-crypto.port.js';
import type { Tx } from '../common/ports/tx.js';
import { ENV } from '../config/env.js';
import type { Env } from '../config/env.js';
import { PrismaService } from '../database/prisma.service.js';
import { MAILER } from '../mail/mailer.js';
import type { Mailer } from '../mail/mailer.js';
import { renderEmail } from '../mail/template.js';
import { REASONS } from '../mail/texts.es.js';
import { parseWebUrl } from '../notifications/notifications.config.js';
import { LIMITS, RateLimitService } from '../rate-limit/index.js';
import { SECOND_FACTOR_LOCKED_TEXTS } from './texts.es.js';

const RECOVERY_CODES = 10;
const PERIOD_SECONDS = 30;

const aad = (userId: string) => `admin_second_factors:${userId}:secret_ciphertext`;

const hashRecovery = (code: string) => createHash('sha256').update(code).digest('base64url');

type Method = 'TOTP' | 'RECOVERY';
type Step = 'ENROLLED' | 'CONFIRMED' | 'PASSED' | 'LOCKED';

/** Time-based codes, required of the administrator before anything under `admin`. */
@Injectable()
export class SecondFactorService {
  private readonly webUrl: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly limiter: RateLimitService,
    private readonly audit: AuditService,
    private readonly logger: PinoLogger,
    @Inject(CONTACT_CRYPTO) private readonly crypto: ContactCrypto,
    @Inject(MAILER) private readonly mailer: Mailer,
    @Inject(ENV) env: Env,
  ) {
    this.webUrl = parseWebUrl(process.env, env.NODE_ENV);
  }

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
    const { data, keyVersion } = this.crypto.encrypt(secret.base32, aad(userId));
    const factor = {
      secretCiphertext: data,
      keyVersion,
      recoveryCodeHashes: recoveryCodes.map(hashRecovery),
    };
    await this.prisma.$transaction(async (tx) => {
      await holdActiveAccount(tx, userId);
      await tx.adminSecondFactor.upsert({
        where: { userId },
        create: { userId, ...factor },
        update: factor,
      });
      await this.record(tx, userId, 'ENROLLED');
    });

    const totp = new TOTP({ issuer: appConfig.displayName, label: 'admin', secret });
    return { otpauthUri: totp.toString(), recoveryCodes };
  }

  /** Proves the authenticator works, which turns the second factor on. */
  async confirm(request: Request, session: SessionContext, code: string): Promise<void> {
    const factor = await this.factor(session.userId);
    if (factor.confirmedAt) throw new AppError('ALREADY_ENROLLED', 409);

    await this.attempt(request, session, 'TOTP', async (tx) => {
      if (!(await this.checkTotp(tx, session.userId, factor, code))) return false;
      await tx.adminSecondFactor.update({
        where: { userId: session.userId },
        data: { confirmedAt: new Date() },
      });
      await this.record(tx, session.userId, 'CONFIRMED');
      return true;
    });
    this.logger.info({ userId: session.userId }, 'Second factor enrolled');
  }

  /** Accepts the current code of the authenticator or a recovery code, once. */
  async verify(request: Request, session: SessionContext, code: string): Promise<void> {
    const factor = await this.factor(session.userId);
    if (!factor.confirmedAt) throw new AppError('INVALID_CODE', 400);

    const method: Method = /^\d{6}$/.test(code) ? 'TOTP' : 'RECOVERY';
    await this.attempt(request, session, method, (tx) =>
      method === 'TOTP'
        ? this.checkTotp(tx, session.userId, factor, code)
        : this.spendRecovery(tx, session.userId, code.toLowerCase()),
    );
  }

  /**
   * One guess. A code of the authenticator is one of a million with three good
   * at a time, so after ten wrong ones in a row it takes one a day, and the
   * administrator is told. Recovery codes are too long to guess and keep working.
   */
  private async attempt(
    request: Request,
    { userId, sessionId }: SessionContext,
    method: Method,
    check: (tx: Tx) => Promise<boolean>,
  ): Promise<void> {
    // Per session, so that somebody else guessing does not hold the administrator.
    const soon = { rule: LIMITS.secondFactor, subject: sessionId };
    await this.limiter.enforce(request, [soon]);
    const failures = { rule: LIMITS.totpFailures, subject: userId };
    const whileFailing = { rule: LIMITS.totpWhileFailing, subject: userId };
    // Counted before looking, so guesses from many sessions at once cannot get past.
    const counted = method === 'TOTP' ? await this.limiter.consume([failures]) : null;
    if (counted?.ok === false && !(await this.limiter.consume([whileFailing])).ok) {
      request.res?.setHeader('Retry-After', LIMITS.totpWhileFailing.windowSeconds);
      throw new AppError('TOO_MANY_ATTEMPTS', 429);
    }

    const passed = await this.prisma.$transaction(async (tx) => {
      await holdActiveAccount(tx, userId);
      if (!(await check(tx))) return false;
      const used = await this.limiter.used(failures);
      await tx.deviceSession.updateMany({
        where: { id: sessionId },
        data: { secondFactorAt: new Date() },
      });
      // The attempt that got in is not a failure, though it was counted.
      const failedBefore = counted?.ok ? used - 1 : used;
      await this.record(tx, userId, 'PASSED', { method, failedBefore });
      return true;
    });

    if (!passed) {
      this.logger.warn({ userId }, 'Second factor rejected');
      if (counted?.ok && counted.remaining === 0) await this.lock(userId);
      throw new AppError('INVALID_CODE', 400);
    }
    for (const check of [soon, failures, whileFailing]) await this.limiter.forget(check);
  }

  private async lock(userId: string): Promise<void> {
    await this.limiter.consume([{ rule: LIMITS.totpWhileFailing, subject: userId }]);
    await this.prisma.$transaction((tx) => this.record(tx, userId, 'LOCKED'));

    const { email } = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (!email) return;
    const content = renderEmail(
      {
        ...SECOND_FACTOR_LOCKED_TEXTS,
        reason: REASONS.admin,
        role: 'admin',
      },
      this.webUrl,
    );
    // Not awaited: the answer does not wait for the mail provider, nor fail with it.
    void this.mailer.send({ id: randomUUID(), to: [email], ...content }).catch((error: unknown) => {
      this.logger.error({ err: error }, 'The administrator was not told of the guesses');
    });
  }

  private async record(
    tx: Tx,
    userId: string,
    step: Step,
    details?: { method: Method; failedBefore: number },
  ): Promise<void> {
    await this.audit.record(tx, {
      adminUserId: userId,
      action: `SECOND_FACTOR_${step}`,
      targetType: 'ADMIN_SECOND_FACTOR',
      targetId: userId,
      details,
    });
  }

  private async checkTotp(
    tx: Tx,
    userId: string,
    { secretCiphertext, keyVersion }: { secretCiphertext: Uint8Array; keyVersion: number },
    code: string,
  ): Promise<boolean> {
    const base32 = this.crypto.decrypt(secretCiphertext, keyVersion, aad(userId));
    const totp = new TOTP({ secret: Secret.fromBase32(base32) });
    const delta = totp.validate({ token: code, window: 1 });
    if (delta === null) return false;

    // A code stays valid for a while, so the step it belongs to is spent.
    const step = Math.floor(Date.now() / 1000 / PERIOD_SECONDS) + delta;
    const { count } = await tx.idempotencyKey.createMany({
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

  private async spendRecovery(tx: Tx, userId: string, code: string): Promise<boolean> {
    const hash = hashRecovery(code);
    const spent = await tx.$executeRaw`
      UPDATE admin_second_factors
      SET recovery_code_hashes = array_remove(recovery_code_hashes, ${hash})
      WHERE user_id = ${userId}::uuid AND ${hash} = ANY(recovery_code_hashes)`;
    return spent === 1;
  }

  private async factor(userId: string) {
    const factor = await this.prisma.adminSecondFactor.findUnique({ where: { userId } });
    if (!factor) throw new AppError('INVALID_CODE', 400);
    return factor;
  }
}
