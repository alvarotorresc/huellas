// Putting a report away for lack of news, and bringing it back. Unlike closing it,
// neither is the end: its matches keep their state, and the sightings that went
// with it return with it.
import { criticalDedupeKey, keepsSightingAlive } from '@huellas/shared';
import { Inject, Injectable } from '@nestjs/common';
import { AppError } from '../common/app-error.js';
import { copyPhotos } from '../common/photos/photo-rows.js';
import { ANIMAL_PORT } from '../common/ports/animal.port.js';
import type { AnimalPort } from '../common/ports/animal.port.js';
import { NOTIFICATION_PORT } from '../common/ports/notification.port.js';
import type { NotificationPort } from '../common/ports/notification.port.js';
import type { Tx } from '../common/ports/tx.js';
import type { LostReport } from '../generated/prisma/client.js';
import { REOPENING_MONTHS } from './report-deadlines.js';
import { endingOf, lockedMatches } from './report-ending.js';
import { lockAnimalRow } from './report-rules.js';

/** Why a report that was put away cannot be brought back, or `null` when it can. */
export function reopeningRefusal(
  report: Pick<LostReport, 'archivedAt' | 'withdrawnAt' | 'exactLat'>,
  animalStatus: string,
  now: Date,
): 'withdrawn' | 'too_old' | 'animal_back' | null {
  if (report.withdrawnAt) return 'withdrawn';
  const until = new Date(report.archivedAt!);
  until.setUTCMonth(until.getUTCMonth() + REOPENING_MONTHS);
  if (now > until) return 'too_old';
  // Marked as back home since: losing it again is a new report. Its exact point
  // went then, so there is nothing left to search from.
  return animalStatus === 'UNRESOLVED' && report.exactLat !== null ? null : 'animal_back';
}

@Injectable()
export class ReportArchiving {
  constructor(
    @Inject(ANIMAL_PORT) private readonly animals: AnimalPort,
    @Inject(NOTIFICATION_PORT) private readonly notifications: NotificationPort,
  ) {}

  /** `report` is locked by the caller and is open. */
  async archive(tx: Tx, report: LostReport, now: Date): Promise<void> {
    for (const match of await lockedMatches(tx, report.id)) {
      const { sighting } = match;
      // The clock of what a shelter holds is stopped, whatever happens to a report.
      if (!sighting.shelterId && endingOf(match, false) !== 'KEEP') {
        await tx.sighting.update({
          where: { id: sighting.id },
          // The same moment as the report, which is how they are told apart on the way back.
          data: { status: 'ARCHIVED', archivedAt: now, custodyCheckSentAt: null },
        });
      }
      if (report.ownerUserId) {
        await this.notifications.cancel(
          tx,
          criticalDedupeKey(report.ownerUserId, report.id, sighting.id),
        );
      }
    }
    await tx.lostReport.update({
      where: { id: report.id },
      data: { status: 'ARCHIVED', archivedAt: now, matchingPendingAt: null },
    });

    const animal = await tx.animal.findUniqueOrThrow({ where: { id: report.animalId } });
    if (animal.status === 'LOST') {
      await this.animals.setStatus(tx, report.animalId, 'UNRESOLVED', 'SYSTEM');
    }
    if (report.ownerUserId) {
      await this.notifications.notify(tx, {
        key: 'REPORT_ARCHIVED',
        recipient: { userId: report.ownerUserId },
        entity: { type: 'LOST_REPORT', id: report.id },
        occurrence: `${now.getTime()}`,
      });
    }
  }

  /** `report` is locked by the caller and is archived. */
  async reopen(tx: Tx, report: LostReport, now: Date): Promise<void> {
    await lockAnimalRow(tx, report.animalId);
    const open = await tx.lostReport.findFirst({
      where: { animalId: report.animalId, status: 'OPEN' },
      select: { id: true },
    });
    if (open) throw new AppError('ANIMAL_HAS_OPEN_REPORT', 409, { reportId: open.id });

    const animal = await tx.animal.findUniqueOrThrow({ where: { id: report.animalId } });
    const refusal = reopeningRefusal(report, animal.status, now);
    if (refusal === 'withdrawn') throw new AppError('CONTENT_WITHDRAWN', 409);
    if (refusal) {
      throw new AppError('REPORT_CANNOT_REOPEN', 409, [{ field: 'report', code: refusal }]);
    }

    await tx.lostReport.update({
      where: { id: report.id },
      data: {
        status: 'OPEN',
        archivedAt: null,
        renewedAt: now,
        reminderCount: 0,
        matchingPendingAt: now,
      },
    });
    await this.animals.setStatus(tx, report.animalId, 'LOST', 'OWNER');
    await this.bringBack(tx, report);
    await this.restorePhotos(tx, report);
  }

  /** The sightings that were put away with the report, as they were. */
  private async bringBack(tx: Tx, report: LostReport): Promise<void> {
    for (const match of await lockedMatches(tx, report.id)) {
      const { sighting } = match;
      const wentWithIt =
        sighting.status === 'ARCHIVED' &&
        sighting.archivedAt?.getTime() === report.archivedAt!.getTime() &&
        !sighting.shelterId &&
        keepsSightingAlive(match);
      if (!wentWithIt) continue;
      // Nobody can be said to have an animal without a way of reaching them.
      const unreachable =
        sighting.inCustody &&
        !sighting.anonymizedAt &&
        (await tx.sightingContact.count({ where: { sightingId: sighting.id } })) === 0;
      if (unreachable) continue;
      await tx.sighting.update({
        where: { id: sighting.id },
        data: {
          status: match.status === 'ACCEPTED' && match.holdsSighting ? 'CONFIRMED' : 'ACTIVE',
          archivedAt: null,
        },
      });
    }
  }

  /** Old photos of what was put away are deleted: the profile still has the animal's. */
  private async restorePhotos(tx: Tx, report: LostReport): Promise<void> {
    if ((await tx.photo.count({ where: { lostReportId: report.id } })) > 0) return;
    const photos = await tx.photo.findMany({ where: { animalId: report.animalId } });
    await tx.photo.createMany({
      data: copyPhotos(photos).map((photo) => ({ ...photo, lostReportId: report.id })),
    });
  }
}
