// The number of an owner, one report at a time and only when asked. Past its limits
// it answers as if there were no number, so that nobody learns where the limit is.
import { isReportPublic } from '@huellas/shared';
import type { LostReportPhone } from '@huellas/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { PinoLogger } from 'nestjs-pino';
import { AppError } from '../common/app-error.js';
import { decryptOwnerPhone } from '../common/owner-phone.js';
import { CONTACT_CRYPTO } from '../common/ports/contact-crypto.port.js';
import type { ContactCrypto } from '../common/ports/contact-crypto.port.js';
import { PrismaService } from '../database/prisma.service.js';
import { LIMITS, RateLimitService } from '../rate-limit/index.js';
import { codeFrom } from './public-pages.service.js';

/** Requests for one report in a day from which somebody should have a look. */
const MANY_REQUESTS = 100;

const notAvailable = () => new AppError('PHONE_NOT_AVAILABLE', 404);

@Injectable()
export class PhoneService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly rates: RateLimitService,
    private readonly logger: PinoLogger,
    @Inject(CONTACT_CRYPTO) private readonly crypto: ContactCrypto,
  ) {}

  async show(request: Request, input: string): Promise<LostReportPhone> {
    const report = await this.prisma.lostReport.findFirst({
      where: { shortCode: { code: codeFrom(input) } },
    });
    if (!report || isReportPublic(report, new Date()) !== 'FULL' || !report.ownerPhoneCiphertext) {
      throw notAvailable();
    }

    const { id } = report;
    const perReport = this.rates
      .forOrigin(request, LIMITS.phonePerReport)
      .map((check) => ({ ...check, subject: `${check.subject}:${id}` }));
    const outcome = await this.rates.consume([
      ...perReport,
      ...this.rates.forOrigin(request, LIMITS.phoneDistinctReports, id),
    ]);
    if (!outcome.ok) {
      this.logger.warn({ bucket: outcome.bucket }, 'Rate limit reached');
      throw notAvailable();
    }
    await this.watch(id);
    return { phone: decryptOwnerPhone(this.crypto, report)!, scamWarningKey: 'SCAM_WARNING' };
  }

  private async watch(reportId: string): Promise<void> {
    const { bucket, windowSeconds } = LIMITS.phoneDistinctReports;
    const requests = await this.prisma.rateLimitHit.count({
      where: {
        bucket,
        objectId: reportId,
        createdAt: { gt: new Date(Date.now() - windowSeconds * 1000) },
      },
    });
    if (requests >= MANY_REQUESTS) {
      this.logger.warn({ reportId, requests }, 'Many requests for the phone of one report');
    }
  }
}
