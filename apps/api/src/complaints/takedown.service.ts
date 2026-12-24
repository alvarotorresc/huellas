// Taking content out of public and putting it back. What was live keeps the state
// it had; what had already ended is only marked. Either way its photos stop being
// served at once, also from an address that was signed before.
import { canTransition, criticalDedupeKey, machines } from '@huellas/shared';
import { Inject, Injectable } from '@nestjs/common';
import { AppError } from '../common/app-error.js';
import { ANIMAL_PORT } from '../common/ports/animal.port.js';
import type { AnimalPort } from '../common/ports/animal.port.js';
import { MATCH_PORT } from '../common/ports/match.port.js';
import type { MatchPort } from '../common/ports/match.port.js';
import { MATCHING_PORT } from '../common/ports/matching.port.js';
import type { MatchingPort } from '../common/ports/matching.port.js';
import { NOTIFICATION_PORT } from '../common/ports/notification.port.js';
import type { NotificationPort, NotificationRecipient } from '../common/ports/notification.port.js';
import type { Tx } from '../common/ports/tx.js';
import type { LostReport, Sighting } from '../generated/prisma/client.js';
import type { ContentKind } from './targets.js';

export type RemovableKind = Exclude<ContentKind, 'SHELTER'>;

/** Who is told that something of theirs was taken down, and about what. */
export interface Removal {
  author: NotificationRecipient | null;
  variant: 'report' | 'sighting' | 'listing';
}

const gone = () => new AppError('INVALID_TRANSITION', 409);
const notFound = () => new AppError('NOT_FOUND', 404);
const notWithdrawn = () => new AppError('NOT_WITHDRAWN', 409);

/** Whether ending this report is what took the sighting out of sight. */
function putAwayBy(report: LostReport, matchId: string, sighting: Sighting): boolean {
  const closedFor =
    sighting.status === 'ARCHIVED' ||
    (sighting.status === 'CLOSED' && sighting.closeCause === 'REPORT_CLOSED');
  if (report.resolvingMatchId === matchId) return closedFor;
  const ended = report.closedAt ?? report.archivedAt;
  return sighting.status === 'ARCHIVED' && sighting.archivedAt?.getTime() === ended?.getTime();
}

@Injectable()
export class Takedown {
  constructor(
    @Inject(MATCH_PORT) private readonly matches: MatchPort,
    @Inject(MATCHING_PORT) private readonly matching: MatchingPort,
    @Inject(ANIMAL_PORT) private readonly animals: AnimalPort,
    @Inject(NOTIFICATION_PORT) private readonly notifications: NotificationPort,
  ) {}

  remove(tx: Tx, kind: RemovableKind, id: string): Promise<Removal> {
    if (kind === 'REPORT') return this.removeReport(tx, id);
    if (kind === 'SIGHTING') return this.removeSighting(tx, id);
    return this.removeListing(tx, id);
  }

  restore(tx: Tx, kind: RemovableKind, id: string): Promise<void> {
    if (kind === 'REPORT') return this.restoreReport(tx, id);
    if (kind === 'SIGHTING') return this.restoreSighting(tx, id);
    return this.restoreListing(tx, id);
  }

  private async removeReport(tx: Tx, id: string): Promise<Removal> {
    const report = await this.lockReport(tx, id);
    if (report.status === 'DRAFT') throw notFound();
    if (report.withdrawnAt || report.status === 'WITHDRAWN') throw gone();

    await tx.lostReport.update({
      where: { id },
      data: {
        withdrawnAt: new Date(),
        matchingPendingAt: null,
        ...(report.status === 'OPEN' && { status: 'WITHDRAWN' }),
      },
    });
    await this.releaseSightings(tx, id, report);
    const { ownerUserId } = report;
    return { author: ownerUserId ? { userId: ownerUserId } : null, variant: 'report' };
  }

  /**
   * A report that was taken down holds nothing: what it had confirmed goes back to
   * everybody, and whoever saw the animal is told before anybody calls them.
   */
  private async releaseSightings(tx: Tx, lostReportId: string, report: LostReport): Promise<void> {
    const matches = await tx.match.findMany({
      where: { lostReportId },
      include: { sighting: { include: { contact: { select: { emailDigest: true } } } } },
      orderBy: { sightingId: 'asc' },
    });
    for (const { id, status, holdsSighting, sightingId, sighting } of matches) {
      if (report.ownerUserId) {
        await this.notifications.cancel(
          tx,
          criticalDedupeKey(report.ownerUserId, lostReportId, sightingId),
        );
      }
      if (status !== 'ACCEPTED' || !holdsSighting || sighting.status !== 'CONFIRMED') {
        // What closing or archiving the report put away comes back as well.
        if (putAwayBy(report, id, sighting)) {
          await this.matches.release(tx, sightingId, report.animalId, { putAway: true });
        }
        continue;
      }

      await tx.match.update({ where: { id }, data: { status: 'PENDING' } });
      const { id: decisionId } = await tx.matchDecision.create({
        data: { matchId: id, fromStatus: status, toStatus: 'PENDING', actorKind: 'SYSTEM' },
      });
      await this.matches.release(tx, sightingId, report.animalId);
      if (sighting.shelterId) continue;
      await this.notifications.notify(tx, {
        key: 'SIGHTING_CONFIRMATION_REVERTED',
        recipient:
          sighting.contact?.emailDigest || !sighting.authorUserId
            ? { sightingId }
            : { userId: sighting.authorUserId },
        entity: { type: 'SIGHTING', id: sightingId },
        occurrence: decisionId,
      });
    }
  }

  private async removeSighting(tx: Tx, id: string): Promise<Removal> {
    const sighting = await this.lockSighting(tx, id);
    const { status, shelterId, authorUserId } = sighting;
    if (sighting.withdrawnAt || status === 'WITHDRAWN') throw gone();

    const live = status === 'ACTIVE' || status === 'CONFIRMED';
    await tx.sighting.update({
      where: { id },
      data: {
        withdrawnAt: new Date(),
        matchingPendingAt: null,
        ...(live && { status: 'WITHDRAWN', statusBeforeWithdrawal: status }),
      },
    });
    const matches = await tx.match.findMany({
      where: { sightingId: id },
      include: { lostReport: { select: { ownerUserId: true } } },
    });
    for (const { lostReportId, lostReport } of matches) {
      if (!lostReport.ownerUserId) continue;
      await this.notifications.cancel(
        tx,
        criticalDedupeKey(lostReport.ownerUserId, lostReportId, id),
      );
    }
    // Nobody is asked for a contact about something that is no longer there.
    await tx.contactRequest.deleteMany({
      where: { match: { sightingId: id }, status: { in: ['PENDING', 'REVIEW'] } },
    });

    const author = shelterId
      ? { shelterId }
      : authorUserId
        ? { userId: authorUserId }
        : { sightingId: id };
    return { author, variant: 'sighting' };
  }

  private async removeListing(tx: Tx, id: string): Promise<Removal> {
    const animal = await this.lockAnimal(tx, id);
    const offered = animal.status === 'ADOPTION_AVAILABLE' || animal.status === 'ADOPTION_RESERVED';
    if (!offered || !animal.shelterId) throw gone();

    // Back to being held: nothing of it is public, and it cannot be offered again.
    await tx.animal.update({
      where: { id },
      data: { status: 'AT_SHELTER', withdrawnAt: new Date() },
    });
    return { author: { shelterId: animal.shelterId }, variant: 'listing' };
  }

  private async restoreReport(tx: Tx, id: string): Promise<void> {
    const report = await this.lockReport(tx, id);
    if (!report.withdrawnAt && report.status !== 'WITHDRAWN') throw notWithdrawn();
    if (report.status !== 'WITHDRAWN') {
      await tx.lostReport.update({ where: { id }, data: { withdrawnAt: null } });
      return;
    }
    // Nobody left to run it.
    if (!report.ownerUserId || report.anonymizedAt) throw gone();

    const other = await tx.lostReport.findFirst({
      where: { animalId: report.animalId, status: 'OPEN' },
      select: { id: true },
    });
    if (other) {
      throw new AppError('ANIMAL_HAS_OPEN_REPORT', 409, { reportId: other.id });
    }
    await tx.lostReport.update({
      where: { id },
      // The days it was off count for nothing: its reminders start over.
      data: { status: 'OPEN', withdrawnAt: null, renewedAt: new Date(), reminderCount: 0 },
    });
    const animal = await tx.animal.findUniqueOrThrow({
      where: { id: report.animalId },
      select: { status: true },
    });
    if (canTransition(machines.animal, animal.status, 'LOST', 'OWNER')) {
      await this.animals.setStatus(tx, report.animalId, 'LOST', 'OWNER');
    }
    await this.matching.onReport(tx, id);
  }

  private async restoreSighting(tx: Tx, id: string): Promise<void> {
    const sighting = await this.lockSighting(tx, id);
    if (!sighting.withdrawnAt && sighting.status !== 'WITHDRAWN') throw notWithdrawn();
    if (sighting.status !== 'WITHDRAWN') {
      await tx.sighting.update({ where: { id }, data: { withdrawnAt: null } });
      return;
    }
    const previous = sighting.statusBeforeWithdrawal!;
    // The contact of something taken down is deleted after a month, and nobody
    // can be said to have an animal without a way of reaching them.
    const unreachable =
      sighting.inCustody &&
      !sighting.shelterId &&
      !sighting.anonymizedAt &&
      (await tx.sightingContact.count({ where: { sightingId: id } })) === 0;
    await tx.sighting.update({
      where: { id },
      data: {
        status: previous,
        statusBeforeWithdrawal: null,
        withdrawnAt: null,
        // Nor do they count against the days of a sighting.
        expiryAnchorAt: new Date(),
        custodyCheckSentAt: null,
        ...(unreachable && { inCustody: false, currentLocation: null }),
      },
    });
    // The report that had confirmed it may have ended in the meantime.
    const held = await tx.match.count({
      where: { sightingId: id, status: 'ACCEPTED', holdsSighting: true },
    });
    if (previous === 'CONFIRMED' && held === 0) {
      await tx.sighting.update({ where: { id }, data: { status: 'ACTIVE' } });
    }
    await this.matching.onSighting(tx, id);
  }

  private async restoreListing(tx: Tx, id: string): Promise<void> {
    const animal = await this.lockAnimal(tx, id);
    if (!animal.withdrawnAt) throw notWithdrawn();
    await tx.animal.update({ where: { id }, data: { withdrawnAt: null } });
    // Meanwhile it may have gone home or been claimed: then it stays where it is.
    if (animal.status === 'AT_SHELTER') {
      await tx.animal.update({ where: { id }, data: { status: 'ADOPTION_AVAILABLE' } });
    }
  }

  /**
   * The account of the owner, then the report, then the sightings it was matched
   * with: the order decisions and account deletions take them in.
   */
  private async lockReport(tx: Tx, id: string) {
    await tx.$queryRaw`
      SELECT 1 FROM users
      WHERE id = (SELECT owner_user_id FROM lost_reports WHERE id = ${id}::uuid) FOR SHARE`;
    await tx.$queryRaw`SELECT 1 FROM lost_reports WHERE id = ${id}::uuid FOR UPDATE`;
    await tx.$queryRaw`
      SELECT id FROM sightings
      WHERE id IN (SELECT sighting_id FROM matches WHERE lost_report_id = ${id}::uuid)
      ORDER BY id FOR UPDATE`;
    const report = await tx.lostReport.findUnique({ where: { id } });
    if (!report) throw notFound();
    return report;
  }

  private async lockSighting(tx: Tx, id: string) {
    await tx.$queryRaw`
      SELECT 1 FROM users
      WHERE id = (SELECT author_user_id FROM sightings WHERE id = ${id}::uuid) FOR SHARE`;
    await tx.$queryRaw`SELECT 1 FROM sightings WHERE id = ${id}::uuid FOR UPDATE`;
    const sighting = await tx.sighting.findUnique({ where: { id } });
    if (!sighting) throw notFound();
    return sighting;
  }

  private async lockAnimal(tx: Tx, id: string) {
    await tx.$queryRaw`
      SELECT 1 FROM shelters
      WHERE id = (SELECT shelter_id FROM animals WHERE id = ${id}::uuid) FOR SHARE`;
    await tx.$queryRaw`SELECT 1 FROM animals WHERE id = ${id}::uuid FOR UPDATE`;
    const animal = await tx.animal.findUnique({ where: { id } });
    if (!animal || animal.anonymizedAt) throw notFound();
    return animal;
  }
}
