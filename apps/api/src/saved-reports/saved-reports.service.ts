// The reports somebody saved. One that closes or is archived leaves the list of
// open ones by itself and stays with the way it ended, until they remove it.
import { appConfig, isReportPublic, parseCode } from '@huellas/shared';
import type { SavedReportDto, SavedReportsQuery } from '@huellas/shared';
import { Inject, Injectable } from '@nestjs/common';
import { AppError } from '../common/app-error.js';
import { holdActiveAccount } from '../common/held-account.js';
import { Page } from '../common/page.js';
import { PHOTO_STORAGE } from '../common/ports/photo-storage.port.js';
import type { PhotoStorage } from '../common/ports/photo-storage.port.js';
import { codeOf } from '../common/views/public-fields.js';
import { openPublicReport, PUBLIC_REPORT } from '../common/views/public-report.js';
import type { ReportRow } from '../common/views/public-report.js';
import { PrismaService } from '../database/prisma.service.js';
import type { Prisma } from '../generated/prisma/client.js';

const notAvailable = () => new AppError('NOT_AVAILABLE', 404);

interface Cursor {
  savedAt: string;
  reportId: string;
}

const encode = ({ savedAt, reportId }: Cursor) =>
  Buffer.from(JSON.stringify([savedAt, reportId])).toString('base64url');

function decode(cursor: string): Cursor {
  let value: unknown;
  try {
    value = JSON.parse(Buffer.from(cursor, 'base64url').toString());
  } catch {
    value = null;
  }
  const [savedAt, reportId] = Array.isArray(value) ? (value as unknown[]) : [];
  if (
    typeof savedAt !== 'string' ||
    Number.isNaN(Date.parse(savedAt)) ||
    typeof reportId !== 'string' ||
    !/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(reportId)
  ) {
    throw new AppError('VALIDATION_ERROR', 400, [{ field: 'cursor', code: 'invalid' }]);
  }
  return { savedAt, reportId };
}

/** What moderation withdrew, and what was never published, is not shown at all. */
const SHOWN = {
  status: { in: ['OPEN', 'CLOSED', 'ARCHIVED'] },
} satisfies Prisma.LostReportWhereInput;

@Injectable()
export class SavedReportsService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(PHOTO_STORAGE) private readonly storage: PhotoStorage,
  ) {}

  async list(userId: string, { cursor, limit }: SavedReportsQuery): Promise<Page<SavedReportDto>> {
    const after = cursor === undefined ? undefined : decode(cursor);
    const rows = await this.prisma.savedReport.findMany({
      where: {
        userId,
        lostReport: SHOWN,
        ...(after && {
          OR: [
            { createdAt: { lt: new Date(after.savedAt) } },
            { createdAt: new Date(after.savedAt), lostReportId: { lt: after.reportId } },
          ],
        }),
      },
      include: { lostReport: { include: PUBLIC_REPORT } },
      orderBy: [{ createdAt: 'desc' }, { lostReportId: 'desc' }],
      take: limit + 1,
    });
    const shown = rows.slice(0, limit);
    const last = shown.at(-1);
    return new Page(
      shown.map((row) => this.view(row.lostReport, row.createdAt)),
      rows.length > limit && last
        ? encode({ savedAt: last.createdAt.toISOString(), reportId: last.lostReportId })
        : null,
    );
  }

  /** Only what anybody can open now can be saved. */
  async save(userId: string, input: string): Promise<void> {
    const report = await this.find(input);
    if (!report || isReportPublic(report, new Date()) !== 'FULL') throw notAvailable();
    await this.prisma.$transaction(async (tx) => {
      await holdActiveAccount(tx, userId);
      await tx.savedReport.createMany({
        data: { userId, lostReportId: report.id },
        skipDuplicates: true,
      });
    });
  }

  /** Removing one that is not saved changes nothing. */
  async remove(userId: string, input: string): Promise<void> {
    const report = await this.find(input);
    if (!report) throw notAvailable();
    await this.prisma.savedReport.deleteMany({ where: { userId, lostReportId: report.id } });
  }

  private async find(input: string) {
    const code = parseCode(input, appConfig.codePrefix);
    if (!code) return null;
    return this.prisma.lostReport.findFirst({ where: { shortCode: { code } } });
  }

  private view(report: ReportRow, savedAt: Date): SavedReportDto {
    const when = savedAt.toISOString();
    if (report.status === 'OPEN' && !report.anonymizedAt) {
      return { report: openPublicReport(report, this.storage), savedAt: when };
    }
    const outcome =
      report.status === 'ARCHIVED'
        ? 'ARCHIVED'
        : report.closeReason === 'FOUND'
          ? 'FOUND'
          : 'CLOSED';
    return {
      report: { code: codeOf(report.shortCode), name: report.name },
      outcome,
      savedAt: when,
    };
  }
}
