import { appConfig, formatCode } from '@huellas/shared';
import type { ReportLinkView } from '@huellas/shared';
import { Injectable } from '@nestjs/common';
import { AppError } from '../common/app-error.js';
import { PrismaService } from '../database/prisma.service.js';
import { reopeningRefusal } from './report-archiving.js';
import { readReportLink } from './report-link.js';
import { ReportRenewalService } from './report-renewal.service.js';

/** How long after a report was closed its link still says so. */
const DAYS_AFTER_CLOSING = 90;
const DAY_MS = 24 * 60 * 60 * 1000;

@Injectable()
export class ReportLinksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly renewal: ReportRenewalService,
  ) {}

  async view(token: string): Promise<ReportLinkView> {
    return (await this.open(token)).view;
  }

  async keep(token: string): Promise<ReportLinkView> {
    const { ownerUserId, reportId } = await this.open(token);
    await this.renewal.keep(ownerUserId, reportId);
    return (await this.open(token)).view;
  }

  /** Anything that is not a working link of this owner answers the same. */
  private async open(token: string) {
    const link = readReportLink(token);
    const report =
      link &&
      (await this.prisma.lostReport.findUnique({
        where: { id: link.reportId },
        include: {
          owner: { select: { email: true, status: true } },
          shortCode: true,
          animal: { select: { status: true } },
        },
      }));
    const email = report?.owner?.status === 'ACTIVE' ? report.owner.email : null;
    const now = new Date();
    const longClosed =
      report?.closedAt && now.getTime() - report.closedAt.getTime() > DAYS_AFTER_CLOSING * DAY_MS;
    if (!link || !report?.shortCode || !email || !link.signedFor(email) || longClosed) {
      throw new AppError('LINK_EXPIRED', 400);
    }

    const action = async (): Promise<ReportLinkView['action']> => {
      if (report.status === 'OPEN') return 'RENEW';
      if (report.status !== 'ARCHIVED') return null;
      if (reopeningRefusal(report, report.animal.status, now)) return null;
      const other = await this.prisma.lostReport.count({
        where: { animalId: report.animalId, status: 'OPEN' },
      });
      return other === 0 ? 'REOPEN' : null;
    };
    const view: ReportLinkView = {
      code: formatCode(report.shortCode.code, appConfig.codePrefix),
      name: report.name,
      species: report.species,
      status: report.status,
      action: await action(),
    };
    return { view, reportId: report.id, ownerUserId: report.ownerUserId! };
  }
}
