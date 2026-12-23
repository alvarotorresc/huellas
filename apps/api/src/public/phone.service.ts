// The number of an owner, one report at a time and only when asked, at the price of
// a proof of work. Past its limits it answers as if there were no number, so that
// nobody learns where the limit is. The ceiling for everybody slows down whoever
// collects numbers, and never takes from a neighbour the one they came for.
import { isReportPublic } from '@huellas/shared';
import type { LostReportPhone } from '@huellas/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { PinoLogger } from 'nestjs-pino';
import { CaptchaService } from '../captcha/index.js';
import { AppError } from '../common/app-error.js';
import { decryptOwnerPhone } from '../common/owner-phone.js';
import { CONTACT_CRYPTO } from '../common/ports/contact-crypto.port.js';
import type { ContactCrypto } from '../common/ports/contact-crypto.port.js';
import { PrismaService } from '../database/prisma.service.js';
import { LIMITS, RateLimitService } from '../rate-limit/index.js';
import { codeFrom } from './public-pages.service.js';

/** Requests for one report in a day from which somebody should have a look. */
const MANY_REQUESTS = 100;
/** How much of the daily ceiling is gone when the first alarm is raised. */
const ALARM_AT = 0.8;

/** How many phone numbers are given in a day, to everybody together. */
export const PHONE_DAILY_REQUESTS = Symbol('PhoneDailyRequests');

const notAvailable = () => new AppError('PHONE_NOT_AVAILABLE', 404);

@Injectable()
export class PhoneService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly rates: RateLimitService,
    private readonly captcha: CaptchaService,
    private readonly logger: PinoLogger,
    @Inject(CONTACT_CRYPTO) private readonly crypto: ContactCrypto,
    @Inject(PHONE_DAILY_REQUESTS) private readonly dailyRequests: number,
  ) {}

  async show(request: Request, input: string, captcha?: string): Promise<LostReportPhone> {
    // Before anything is looked up, so that every guess at a code costs the same.
    await this.captcha.assert(captcha);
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
    const own = await this.rates.consume([
      ...perReport,
      ...this.rates.forOrigin(request, LIMITS.phoneDistinctReports, id),
    ]);
    if (!own.ok) {
      this.logger.warn({ bucket: own.bucket }, 'Rate limit reached');
      throw notAvailable();
    }
    // The last check is the one of the whole connection: with all its numbers but
    // one still to ask for, this is the only report it has asked about.
    const first = own.left.at(-1)! === this.rates.widest(request, LIMITS.phoneDistinctReports) - 1;
    await this.countForEverybody(`${this.rates.connectionOf(request)}:${id}`, first);
    await this.watch(id);
    return { phone: decryptOwnerPhone(this.crypto, report)!, scamWarningKey: 'SCAM_WARNING' };
  }

  private async countForEverybody(asked: string, first: boolean): Promise<void> {
    const rule = { ...LIMITS.phonesEveryone, limit: this.dailyRequests };
    const outcome = await this.rates.consume([{ rule, subject: 'all', objectId: asked }]);
    if (!outcome.ok) {
      this.logger.error('Daily phone request limit reached');
      if (!first) throw notAvailable();
    } else if (rule.limit - outcome.remaining === Math.ceil(rule.limit * ALARM_AT)) {
      this.logger.error('Daily phone request limit nearly reached');
    }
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
