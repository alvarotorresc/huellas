// Whose report it is. Somebody else's answers the same as one that does not exist.
import type { OwnerLostReport } from '@huellas/shared';
import { Inject, Injectable } from '@nestjs/common';
import { AppError } from '../common/app-error.js';
import { holdActiveAccount } from '../common/held-account.js';
import { PHOTO_STORAGE } from '../common/ports/photo-storage.port.js';
import type { PhotoStorage } from '../common/ports/photo-storage.port.js';
import type { Tx } from '../common/ports/tx.js';
import { OWNER_REPORT, toOwnerLostReport } from '../common/views/owner-lost-report.js';
import { PrismaService } from '../database/prisma.service.js';
import type { LostReport } from '../generated/prisma/client.js';

@Injectable()
export class OwnedReports {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(PHOTO_STORAGE) private readonly storage: PhotoStorage,
  ) {}

  /** Holds the account and the report until the transaction ends, so that changes cannot cross. */
  async lock(tx: Tx, userId: string, reportId: string): Promise<LostReport> {
    await holdActiveAccount(tx, userId);
    await tx.$queryRaw`SELECT 1 FROM lost_reports WHERE id = ${reportId}::uuid FOR UPDATE`;
    const report = await tx.lostReport.findFirst({ where: { id: reportId, ownerUserId: userId } });
    if (!report) throw new AppError('NOT_FOUND', 404);
    return report;
  }

  async list(userId: string): Promise<OwnerLostReport[]> {
    const reports = await this.prisma.lostReport.findMany({
      where: { ownerUserId: userId },
      include: OWNER_REPORT,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    return reports.map((report) => toOwnerLostReport(report, this.storage));
  }

  async get(userId: string, reportId: string): Promise<OwnerLostReport> {
    const report = await this.prisma.lostReport.findFirst({
      where: { id: reportId, ownerUserId: userId },
      include: OWNER_REPORT,
    });
    if (!report) throw new AppError('NOT_FOUND', 404);
    return toOwnerLostReport(report, this.storage);
  }
}
