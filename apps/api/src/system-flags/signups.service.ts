// Stopping new accounts, by the administrator or because the disk is about to fill.
// Accounts that exist keep working, and whoever has none can still report an animal
// without one, search, and leave an address to be told when sign-ups open again.
import type { Switches } from '@huellas/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import { AuditService } from '../audit/index.js';
import { SIGNUPS_PAUSED_FLAG } from '../auth/sign-in.service.js';
import { CaptchaService } from '../captcha/index.js';
import { CONTACT_CRYPTO } from '../common/ports/contact-crypto.port.js';
import type { ContactCrypto } from '../common/ports/contact-crypto.port.js';
import { SPEND } from '../common/ports/spend.port.js';
import type { Spend } from '../common/ports/spend.port.js';
import type { Tx } from '../common/ports/tx.js';
import { contactAad } from '../crypto/encrypted-columns.js';
import { PrismaService } from '../database/prisma.service.js';
import { RateLimitService } from '../rate-limit/index.js';

const STATE = 'signups.state';
const WAITLIST_PER_ORIGIN = { bucket: 'waitlist-origin', limit: 3, windowSeconds: 24 * 60 * 60 };

const stateSchema = z.object({
  by: z.enum(['ADMIN', 'SPEND']).nullable().default(null),
  /** The administrator opened them again with the disk still full. */
  keptOpen: z.boolean().default(false),
});
export type SignupState = z.infer<typeof stateSchema>;

@Injectable()
export class SignupsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly captcha: CaptchaService,
    private readonly limits: RateLimitService,
    @Inject(CONTACT_CRYPTO) private readonly crypto: ContactCrypto,
    @Inject(SPEND) private readonly spend: Spend,
  ) {}

  async paused(tx: Tx = this.prisma): Promise<boolean> {
    const flag = await tx.systemFlag.findUnique({ where: { key: SIGNUPS_PAUSED_FLAG } });
    return flag?.value === true;
  }

  async set(adminUserId: string, paused: boolean): Promise<void> {
    const full = (await this.spend.diskLevel()) >= 3;
    await this.prisma.$transaction(async (tx) => {
      await this.hold(tx);
      await this.write(tx, paused, { by: paused ? 'ADMIN' : null, keptOpen: !paused && full });
      await this.audit.record(tx, {
        adminUserId,
        action: paused ? 'SIGNUPS_PAUSED' : 'SIGNUPS_RESUMED',
        targetType: 'SYSTEM_FLAG',
      });
    });
  }

  /** The last step of the ladder, taken and undone by the service itself. */
  async followDisk(full: boolean): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await this.hold(tx);
      const paused = await this.paused(tx);
      const state = await this.state(tx);
      if (full && !paused && !state.keptOpen) {
        await this.write(tx, true, { by: 'SPEND', keptOpen: false });
      } else if (!full && state.by === 'SPEND') {
        await this.write(tx, false, { by: null, keptOpen: false });
      } else if (!full && state.keptOpen) {
        await this.write(tx, paused, { by: state.by, keptOpen: false });
      }
    });
  }

  async switches(adminUserId: string): Promise<Switches> {
    const gauges = await this.spend.gauges(new Date());
    return this.prisma.$transaction(async (tx) => {
      const paused = await this.paused(tx);
      const { by } = await this.state(tx);
      const waiting = await tx.signupWaitlistEntry.count();
      await this.audit.record(tx, {
        adminUserId,
        action: 'SWITCHES_VIEWED',
        targetType: 'SYSTEM_FLAG',
      });
      return { signups: { paused, pausedBy: paused ? by : null }, waiting, ...gauges };
    });
  }

  /**
   * Keeps an address to tell it once when sign-ups open. With them open there is
   * nothing to wait for; the answer is the same either way.
   */
  async wait(request: Request, email: string, captcha?: string): Promise<void> {
    await this.captcha.assert(captcha);
    await this.limits.enforce(request, this.limits.forOrigin(request, WAITLIST_PER_ORIGIN));
    if (!(await this.paused())) return;

    await this.prisma.$transaction(async (tx) => {
      // The address is encrypted for its row, so the identifier comes first.
      const [{ id }] = await tx.$queryRaw<[{ id: string }]>`SELECT uuidv7()::text AS id`;
      const aad = contactAad('signup_waitlist_entries', id, 'email_ciphertext');
      const { data, keyVersion } = this.crypto.encrypt(email, aad);
      await tx.signupWaitlistEntry.createMany({
        data: [{ id, emailCiphertext: data, emailDigest: this.crypto.digest(email), keyVersion }],
        skipDuplicates: true,
      });
    });
  }

  private async state(tx: Tx): Promise<SignupState> {
    const stored = await tx.systemFlag.findUnique({ where: { key: STATE } });
    return stateSchema.parse(stored?.value ?? {});
  }

  /** One change at a time. */
  private async hold(tx: Tx): Promise<void> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${STATE}, 0))`;
  }

  private async write(tx: Tx, paused: boolean, state: SignupState): Promise<void> {
    for (const [key, value] of [
      [SIGNUPS_PAUSED_FLAG, paused],
      [STATE, state],
    ] as const) {
      await tx.systemFlag.upsert({ where: { key }, create: { key, value }, update: { value } });
    }
  }
}
