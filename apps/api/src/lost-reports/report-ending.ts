// What happens when an open report ends: its matches close, each sighting that a
// person linked to it follows, the animal changes state and whoever helped hears
// about it, all in the transaction of the caller.
import { canTransition, criticalDedupeKey, keepsSightingAlive, machines } from '@huellas/shared';
import { Inject, Injectable, Optional } from '@nestjs/common';
import { ANIMAL_PORT } from '../common/ports/animal.port.js';
import type { AnimalPort } from '../common/ports/animal.port.js';
import { MATCH_PORT } from '../common/ports/match.port.js';
import type { MatchPort } from '../common/ports/match.port.js';
import { NOTIFICATION_PORT } from '../common/ports/notification.port.js';
import type { NotificationPort, NotificationRecipient } from '../common/ports/notification.port.js';
import type { Tx } from '../common/ports/tx.js';
import type { CloseReason, LostReport, Sighting } from '../generated/prisma/client.js';

type Ending = 'CLOSE' | 'ARCHIVE' | 'KEEP';

const recipientOf = (sighting: Sighting): NotificationRecipient => {
  if (sighting.shelterId) return { shelterId: sighting.shelterId };
  return sighting.authorUserId ? { userId: sighting.authorUserId } : { sightingId: sighting.id };
};

@Injectable()
export class ReportEnding {
  constructor(
    @Inject(ANIMAL_PORT) private readonly animals: AnimalPort,
    @Inject(NOTIFICATION_PORT) private readonly notifications: NotificationPort,
    @Optional() @Inject(MATCH_PORT) private readonly matches?: MatchPort,
  ) {}

  /** `report` is locked by the caller and is open. */
  async close(
    tx: Tx,
    report: LostReport,
    reason: CloseReason,
    actor: 'OWNER' | 'SYSTEM',
  ): Promise<void> {
    const matches = await this.lockedMatches(tx, report.id);

    for (const match of matches) {
      const { sighting } = match;
      const live = keepsSightingAlive(match);
      const ending = endingOf(match.status, live, sighting);
      await this.end(tx, sighting.id, ending);
      // Whoever only got a suggestion from the system never spoke about this animal,
      // and what moderation withdrew gets no thanks.
      if ((live || ending === 'CLOSE') && sighting.status !== 'WITHDRAWN') {
        await this.thank(tx, report, sighting, reason);
      }
      if (report.ownerUserId) {
        // News about this report that is still waiting has nothing left to say.
        await this.notifications.cancel(
          tx,
          criticalDedupeKey(report.ownerUserId, report.id, sighting.id),
        );
      }
    }

    await tx.lostReport.update({
      where: { id: report.id },
      data: {
        status: 'CLOSED',
        closedAt: new Date(),
        closeReason: reason,
        matchingPendingAt: null,
      },
    });
    if (matches.length > 0) await this.closeMatches(tx, report.id);
    await this.releaseAnimal(tx, report.animalId, reason, actor);
  }

  /**
   * The matches with what keeps each sighting elsewhere. The sightings are locked
   * first, so a decision being made about one of them finishes before this reads it.
   */
  private async lockedMatches(tx: Tx, reportId: string) {
    await tx.$queryRaw`
      SELECT s.id FROM sightings s
      JOIN matches m ON m.sighting_id = s.id
      WHERE m.lost_report_id = ${reportId}::uuid
      ORDER BY s.id FOR UPDATE OF s`;
    return tx.match.findMany({
      where: { lostReportId: reportId },
      include: {
        sighting: {
          include: {
            matches: {
              where: { lostReportId: { not: reportId }, lostReport: { status: 'OPEN' } },
              select: { status: true, origin: true, endorsedBySighterAt: true },
            },
          },
        },
      },
      orderBy: { sightingId: 'asc' },
    });
  }

  private async end(tx: Tx, sightingId: string, ending: Ending): Promise<void> {
    if (ending === 'KEEP') return;
    const data =
      ending === 'CLOSE'
        ? { status: 'CLOSED' as const, closedAt: new Date(), closeCause: 'REPORT_CLOSED' as const }
        : { status: 'ARCHIVED' as const, archivedAt: new Date() };
    await tx.sighting.update({ where: { id: sightingId }, data });
  }

  private async thank(
    tx: Tx,
    report: LostReport,
    sighting: Sighting,
    reason: CloseReason,
  ): Promise<void> {
    // One per person and report, whatever the number of sightings.
    await this.notifications.notify(tx, {
      key: 'REPORT_CLOSED_THANKS',
      recipient: recipientOf(sighting),
      entity: { type: 'LOST_REPORT', id: report.id },
      params: { variant: reason === 'FOUND' ? 'found' : 'other' },
    });
  }

  private async closeMatches(tx: Tx, reportId: string): Promise<void> {
    // Leaving them open would keep sightings tied to a report that is gone.
    if (!this.matches) throw new Error('No MatchPort to close the matches of a report');
    await this.matches.close(tx, reportId);
  }

  private async releaseAnimal(
    tx: Tx,
    animalId: string,
    reason: CloseReason,
    actor: 'OWNER' | 'SYSTEM',
  ): Promise<void> {
    const animal = await tx.animal.findUnique({
      where: { id: animalId },
      select: { status: true, anonymizedAt: true },
    });
    const to = reason === 'FOUND' ? 'AT_HOME' : 'UNRESOLVED';
    if (
      animal &&
      !animal.anonymizedAt &&
      canTransition(machines.animal, animal.status, to, actor)
    ) {
      await this.animals.setStatus(tx, animalId, to, actor);
    }
  }
}

/**
 * The accepted sighting closes with the report. One that a person linked to it is
 * archived, unless another open report or a shelter still holds it.
 */
function endingOf(
  status: string,
  live: boolean,
  sighting: Sighting & { matches: Parameters<typeof keepsSightingAlive>[0][] },
): Ending {
  if (sighting.status !== 'ACTIVE' && sighting.status !== 'CONFIRMED') return 'KEEP';
  if (status === 'ACCEPTED') return 'CLOSE';
  if (!live || sighting.status !== 'ACTIVE' || sighting.shelterId) return 'KEEP';
  return sighting.matches.some((other) => keepsSightingAlive(other)) ? 'KEEP' : 'ARCHIVE';
}
