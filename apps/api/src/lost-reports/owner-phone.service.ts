// The number an owner lets others ask for. It is stored encrypted and only the
// public route with its limits and the owner can read it.
import type { SessionUser } from '../common/ports/session.port.js';
import { Inject, Injectable } from '@nestjs/common';
import { AppError } from '../common/app-error.js';
import { decryptOwnerPhone, encryptOwnerPhone } from '../common/owner-phone.js';
import { CONTACT_CRYPTO } from '../common/ports/contact-crypto.port.js';
import type { ContactCrypto } from '../common/ports/contact-crypto.port.js';
import { PrismaService } from '../database/prisma.service.js';
import { OwnedReports } from './owned-reports.js';
import { assertEditable } from './report-rules.js';

const REAUTH_MS = 10 * 60 * 1000;

@Injectable()
export class OwnerPhoneService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly owned: OwnedReports,
    @Inject(CONTACT_CRYPTO) private readonly crypto: ContactCrypto,
  ) {}

  /** Changing what a published report shows asks to prove who one is again. */
  async set({ userId, reauthenticatedAt }: SessionUser, reportId: string, phone: string) {
    await this.prisma.$transaction(async (tx) => {
      const report = await this.owned.lock(tx, userId, reportId);
      assertEditable(report.status);
      const fresh = Date.now() - (reauthenticatedAt?.getTime() ?? 0) < REAUTH_MS;
      if (report.status !== 'DRAFT' && !fresh) throw new AppError('REAUTH_REQUIRED', 401);

      await tx.lostReport.update({
        where: { id: reportId },
        data: encryptOwnerPhone(this.crypto, reportId, phone),
      });
    });
  }

  async get(userId: string, reportId: string): Promise<{ phone: string }> {
    const report = await this.prisma.lostReport.findFirst({
      where: { id: reportId, ownerUserId: userId },
    });
    const phone = report && decryptOwnerPhone(this.crypto, report);
    if (!phone) throw new AppError('NOT_FOUND', 404);
    return { phone };
  }

  /** Whatever the state of the report: taking a number away is always possible. */
  async remove(userId: string, reportId: string) {
    await this.prisma.$transaction(async (tx) => {
      await this.owned.lock(tx, userId, reportId);
      await tx.lostReport.update({
        where: { id: reportId },
        data: { ownerPhoneCiphertext: null, ownerPhoneKeyVersion: null },
      });
    });
    return { warningKey: 'PHONE_ALREADY_SHARED' as const };
  }
}
