// Everything else that has served its time.
import { Injectable } from '@nestjs/common';
import { ClockProvider } from '../common/ports/clock.port.js';
import type { Clock } from '../common/ports/clock.port.js';
import { PrismaService } from '../database/prisma.service.js';
import { monthsBefore } from './months.js';
import { RETENTION } from './periods.js';

const DAY_MS = 24 * 60 * 60 * 1000;

@ClockProvider()
@Injectable()
export class OldRecordsClock implements Clock {
  constructor(private readonly prisma: PrismaService) {}

  async run(now: Date): Promise<void> {
    const months = (count: number) => ({ lt: monthsBefore(now, count) });
    const days = (count: number) => new Date(now.getTime() - count * DAY_MS);
    const { prisma } = this;

    // What was taken down, once it is no longer needed to put it back or look into it.
    const withdrawnAt = months(RETENTION.withdrawnMonths);
    await prisma.sighting.deleteMany({ where: { withdrawnAt } });
    await prisma.lostReport.deleteMany({ where: { withdrawnAt } });

    await prisma.complaint.deleteMany({
      where: { resolvedAt: months(RETENTION.complaintMonths) },
    });
    await prisma.anonymousPostingSuspension.deleteMany({
      where: { liftedAt: months(RETENTION.suspensionMonths) },
    });
    // The database refuses to delete a younger entry, whoever asks.
    await prisma.adminAuditLog.deleteMany({
      where: { createdAt: months(RETENTION.adminLogMonths) },
    });
    await prisma.rateLimitHit.deleteMany({
      where: { createdAt: { lt: days(RETENTION.rateLimitDays) } },
    });
    await prisma.knownDevice.deleteMany({ where: { expiresAt: { lt: now } } });
    await prisma.adoptionInterest.deleteMany({
      where: { createdAt: months(RETENTION.interestMonths) },
    });
    await prisma.verificationRequest.deleteMany({
      where: { status: 'REJECTED', resolvedAt: months(RETENTION.rejectedVerificationMonths) },
    });
    // Nobody hears twice about a report, so who heard is kept while it can open again:
    // until it is closed, or for as long as it can be brought back from the archive.
    const gone = { lt: monthsBefore(now, RETENTION.reopeningMonths) };
    await prisma.zoneAlert.deleteMany({
      where: {
        handledAt: { lt: days(RETENTION.zoneAlertDays) },
        OR: [
          { lostReportId: null },
          { lostReport: { status: 'CLOSED' } },
          { lostReport: { anonymizedAt: { not: null } } },
          { lostReport: { status: 'ARCHIVED', archivedAt: gone } },
        ],
      },
    });
    // The ration of an address only looks at the last day.
    await prisma.notification.updateMany({
      where: { sentAt: { lt: days(RETENTION.mailRationDays) }, toDigest: { not: null } },
      data: { toDigest: null, causedBy: null },
    });
    // Which report it was about stays, for the figures; the rest of it goes.
    await prisma.$executeRaw`
      UPDATE notifications
      SET params = CASE WHEN params ? 'lostReportId'
                        THEN jsonb_build_object('lostReportId', params -> 'lostReportId') END
      WHERE sent_at < ${days(RETENTION.notificationDays)}::timestamptz
        AND params - 'lostReportId' <> '{}'::jsonb`;
  }
}
