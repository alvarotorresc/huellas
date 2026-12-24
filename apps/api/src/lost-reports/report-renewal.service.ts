// "I am still looking": renewing an open report, bringing back one that was put
// away and saying that an animal nobody found came home. All of them can be asked
// twice and happen once.
import { dedupeKey } from '@huellas/shared';
import type { AnimalDto, OwnerLostReport } from '@huellas/shared';
import { Inject, Injectable } from '@nestjs/common';
import { ANIMAL_WITH_HISTORY, toAnimalDto } from '../common/animal-dto.js';
import { AppError } from '../common/app-error.js';
import { holdActiveAccount } from '../common/held-account.js';
import { toPhotoDto } from '../common/photos/photo-dto.js';
import { ANIMAL_PORT } from '../common/ports/animal.port.js';
import type { AnimalPort } from '../common/ports/animal.port.js';
import { NOTIFICATION_PORT } from '../common/ports/notification.port.js';
import type { NotificationPort } from '../common/ports/notification.port.js';
import { PHOTO_STORAGE } from '../common/ports/photo-storage.port.js';
import type { PhotoStorage } from '../common/ports/photo-storage.port.js';
import type { Tx } from '../common/ports/tx.js';
import { PrismaService } from '../database/prisma.service.js';
import type { LostReport } from '../generated/prisma/client.js';
import { OwnedReports } from './owned-reports.js';
import { ReportArchiving } from './report-archiving.js';
import { lockAnimalRow } from './report-rules.js';
import { ReportScoring } from './report-scoring.js';

/** Bringing a report back goes through every match it had. */
const TIMEOUT_MS = 15_000;

@Injectable()
export class ReportRenewalService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly owned: OwnedReports,
    private readonly archiving: ReportArchiving,
    private readonly scoring: ReportScoring,
    @Inject(ANIMAL_PORT) private readonly animals: AnimalPort,
    @Inject(PHOTO_STORAGE) private readonly storage: PhotoStorage,
    @Inject(NOTIFICATION_PORT) private readonly notifications: NotificationPort,
  ) {}

  /** The reminders start over from now. */
  renew(userId: string, reportId: string): Promise<OwnerLostReport> {
    return this.change(userId, reportId, async (tx, report) => {
      if (report.status !== 'OPEN') throw new AppError('REPORT_NOT_OPEN', 409);
      await this.restart(tx, report.id);
      return false;
    });
  }

  reopen(userId: string, reportId: string): Promise<OwnerLostReport> {
    return this.change(userId, reportId, async (tx, report) => {
      if (report.status === 'OPEN') return false;
      if (report.status !== 'ARCHIVED') throw new AppError('REPORT_NOT_ARCHIVED', 409);
      await this.archiving.reopen(tx, report, new Date());
      return true;
    });
  }

  /**
   * Renews or brings back, whichever the report needs by now. One tap means the
   * same also when it was put away a moment before.
   */
  keep(userId: string, reportId: string): Promise<OwnerLostReport> {
    return this.change(userId, reportId, async (tx, report) => {
      if (report.status === 'OPEN') {
        await this.restart(tx, report.id);
        return false;
      }
      if (report.status !== 'ARCHIVED') throw new AppError('REPORT_NOT_OPEN', 409);
      await this.archiving.reopen(tx, report, new Date());
      return true;
    });
  }

  /** An animal whose search ended without finding it turned up on its own. */
  async cameBack(userId: string, animalId: string): Promise<AnimalDto> {
    await this.prisma.$transaction(async (tx) => {
      await holdActiveAccount(tx, userId);
      await lockAnimalRow(tx, animalId);
      const animal = await tx.animal.findFirst({
        where: { id: animalId, anonymizedAt: null, owners: { some: { userId } } },
        select: { status: true },
      });
      if (!animal) throw new AppError('NOT_FOUND', 404);
      if (animal.status === 'AT_HOME') return;
      if (animal.status !== 'UNRESOLVED') throw new AppError('ANIMAL_NOT_UNRESOLVED', 409);
      await this.animals.setStatus(tx, animalId, 'AT_HOME', 'OWNER');
      await this.silenceArchive(tx, userId, animalId);
      // Those reports cannot be brought back now.
      await tx.lostReport.updateMany({
        where: { animalId, ownerUserId: userId, status: 'ARCHIVED' },
        data: { exactLat: null, exactLng: null, locationSource: null },
      });
    });
    const animal = await this.prisma.animal.findUniqueOrThrow({
      where: { id: animalId },
      include: ANIMAL_WITH_HISTORY,
    });
    return toAnimalDto(
      animal,
      animal.photos.map((photo) => toPhotoDto(photo, this.storage, { signed: true })),
    );
  }

  /** "We put it away, you can bring it back" has no place once the animal is home. */
  private async silenceArchive(tx: Tx, userId: string, animalId: string): Promise<void> {
    const archived = await tx.lostReport.findMany({
      where: { animalId, ownerUserId: userId, status: 'ARCHIVED' },
      select: { id: true, archivedAt: true },
    });
    for (const { id, archivedAt } of archived) {
      const about = { recipient: userId, entity: id, occurrence: `${archivedAt!.getTime()}` };
      await this.notifications.cancel(tx, dedupeKey('REPORT_ARCHIVED', about));
    }
  }

  private async restart(tx: Tx, reportId: string): Promise<void> {
    await tx.lostReport.update({
      where: { id: reportId },
      data: { renewedAt: new Date(), reminderCount: 0 },
    });
  }

  /** `work` says whether the report came back and has to be compared again. */
  private async change(
    userId: string,
    reportId: string,
    work: (tx: Tx, report: LostReport) => Promise<boolean>,
  ): Promise<OwnerLostReport> {
    const reopened = await this.prisma.$transaction(
      async (tx) => work(tx, await this.owned.lock(tx, userId, reportId)),
      { timeout: TIMEOUT_MS },
    );
    if (reopened) await this.scoring.run(reportId);
    return this.owned.get(userId, reportId);
  }
}
