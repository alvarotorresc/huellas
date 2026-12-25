import { Inject, Injectable } from '@nestjs/common';
import { canBeBornLinked, hardFilters, scoreMatch, THRESHOLDS } from '@levy/shared';
import { AppError } from '../common/app-error.js';
import type { MatchPort } from '../common/ports/match.port.js';
import { SHELTER_CUSTODY } from '../common/ports/shelter-custody.port.js';
import type { ShelterCustody } from '../common/ports/shelter-custody.port.js';
import { MATCHING_PORT } from '../common/ports/matching.port.js';
import type { MatchingPort } from '../common/ports/matching.port.js';
import { NOTIFICATION_PORT } from '../common/ports/notification.port.js';
import type { NotificationPort } from '../common/ports/notification.port.js';
import type { Tx } from '../common/ports/tx.js';
import type { LostReport, Match, MatchStatus, Sighting } from '../generated/prisma/client.js';
import { alertOwner, silenceAlert, storedScore } from '../matching/match-alerts.js';
import { reportSubject, sightingSubject } from '../matching/subjects.js';

/** The list of five a finder chooses from, and the report whose page they came from. */
const MAX_ENDORSED = THRESHOLDS.finderList + 1;

const notACandidate = () => new AppError('REPORT_NOT_A_CANDIDATE', 409);

type Owned = Match & { lostReport: Pick<LostReport, 'ownerUserId' | 'status'> };

const WITH_OWNER = { lostReport: { select: { ownerUserId: true, status: true } } } as const;

/** A change of state that a person or the system made, for the history of the match. */
export function logDecision(
  tx: Tx,
  match: Pick<Match, 'id' | 'status'>,
  toStatus: MatchStatus,
  actorUserId?: string,
) {
  return tx.matchDecision.create({
    data: {
      matchId: match.id,
      fromStatus: match.status,
      toStatus,
      actorKind: actorUserId ? 'OWNER' : 'SYSTEM',
      actorUserId,
    },
  });
}

/** What the rest of the API, and a decision, may do to the matches. */
@Injectable()
export class MatchRecords implements MatchPort {
  constructor(
    @Inject(NOTIFICATION_PORT) private readonly notifications: NotificationPort,
    @Inject(MATCHING_PORT) private readonly matching: MatchingPort,
    @Inject(SHELTER_CUSTODY) private readonly custody: ShelterCustody,
  ) {}

  async release(
    tx: Tx,
    sightingId: string,
    reportAnimalId: string,
    { putAway = false, byShelter = false } = {},
  ): Promise<void> {
    const linked = await this.unblock(tx, sightingId);
    const sighting = await tx.sighting.findUniqueOrThrow({ where: { id: sightingId } });
    const takenByAReport =
      putAway ||
      sighting.status === 'CONFIRMED' ||
      // Put away as found through this report.
      (sighting.status === 'ARCHIVED' && sighting.animalId === reportAnimalId) ||
      (sighting.status === 'CLOSED' && sighting.closeCause === 'REPORT_CLOSED');
    if (takenByAReport) {
      // The contact of something that ended is deleted after a month, and nobody
      // can be said to have an animal without a way of reaching them.
      const unreachable =
        sighting.inCustody &&
        !sighting.shelterId &&
        (await tx.sightingContact.count({ where: { sightingId } })) === 0;
      const before = await this.custody.confirmationUndone(tx, sightingId, reportAnimalId, {
        byShelter,
      });
      await tx.sighting.update({
        where: { id: sightingId },
        data: {
          status: 'ACTIVE',
          closedAt: null,
          closeCause: null,
          archivedAt: null,
          ...(unreachable && { inCustody: false, currentLocation: null }),
          ...(sighting.animalId === reportAnimalId && { animalId: null }),
          ...(before !== undefined && { animalId: before }),
        },
      });
      await this.restoreClaims(tx, sightingId);
    }
    // Whoever was waiting behind gets the sighting back, and hears about it if
    // they never did. In the order in which every report is told about something.
    linked.sort((a, b) => (a.lostReportId < b.lostReportId ? -1 : 1));
    for (const other of linked) {
      const { ownerUserId, status } = other.lostReport;
      if (!ownerUserId || status !== 'OPEN') continue;
      await alertOwner(tx, this.notifications, 'SIGHTING_LINKED', {
        ownerUserId,
        lostReportId: other.lostReportId,
        sightingId,
      });
    }
    await this.matching.onSighting(tx, sightingId);
  }

  async close(tx: Tx, lostReportId: string): Promise<void> {
    // Sightings first, as every decision does, so that neither waits for the other.
    await tx.$queryRaw`
      SELECT id FROM sightings
      WHERE id IN (SELECT sighting_id FROM matches WHERE lost_report_id = ${lostReportId}::uuid)
      ORDER BY id FOR UPDATE`;
    const open = await tx.match.findMany({
      where: { lostReportId, status: { not: 'CLOSED' } },
      include: WITH_OWNER,
      orderBy: { sightingId: 'asc' },
    });
    for (const match of open) {
      await this.move(tx, match, { status: 'CLOSED', statusBeforeBlock: null });
    }
  }

  async block(tx: Tx, sightingId: string, winnerMatchId: string): Promise<void> {
    const others = await tx.match.findMany({
      where: {
        sightingId,
        id: { not: winnerMatchId },
        // An acceptance that never held the sighting gives way like any other.
        OR: [
          { status: { in: ['PENDING', 'REJECTED', 'UNSURE'] } },
          { status: 'ACCEPTED', holdsSighting: false },
        ],
      },
      include: WITH_OWNER,
      orderBy: { id: 'asc' },
    });
    for (const match of others) {
      await this.move(tx, match, {
        status: 'BLOCKED',
        statusBeforeBlock: match.status === 'ACCEPTED' ? 'UNSURE' : match.status,
        holdsSighting: true,
      });
      const { sightingId: id, lostReportId, lostReport } = match;
      const { ownerUserId } = lostReport;
      // Nothing to tell them about a sighting they can no longer decide on.
      if (ownerUserId) {
        await silenceAlert(tx, this.notifications, { ownerUserId, lostReportId, sightingId: id });
      }
    }
  }

  /**
   * Gives every blocked match the state it had. Returns those that a person had
   * linked and nobody has looked at, so that their owners can be told.
   */
  private async unblock(tx: Tx, sightingId: string): Promise<Owned[]> {
    const blocked = await tx.match.findMany({
      where: { sightingId, status: 'BLOCKED' },
      include: WITH_OWNER,
      orderBy: { id: 'asc' },
    });
    for (const match of blocked) {
      // The database guarantees that a blocked match remembers its state.
      await this.move(tx, match, { status: match.statusBeforeBlock!, statusBeforeBlock: null });
    }
    return blocked.filter(
      (match) => match.statusBeforeBlock === 'PENDING' && match.endorsedBySighterAt !== null,
    );
  }

  /** Whoever was waiting for a shelter to answer is waiting again, not merely unsure. */
  private async restoreClaims(tx: Tx, sightingId: string): Promise<void> {
    const waiting = await tx.match.findMany({
      where: {
        sightingId,
        status: 'UNSURE',
        lostReport: { status: 'OPEN' },
        shelterClaim: { status: 'REQUESTED' },
      },
      include: WITH_OWNER,
      orderBy: { id: 'asc' },
    });
    for (const match of waiting) {
      await this.move(tx, match, {
        status: 'ACCEPTED',
        statusBeforeBlock: null,
        holdsSighting: false,
      });
    }
  }

  async endorse(tx: Tx, sightingId: string, lostReportIds: string[]): Promise<void> {
    const ids = [...new Set(lostReportIds)];
    if (ids.length === 0) return;

    await tx.$queryRaw`SELECT id FROM sightings WHERE id = ${sightingId}::uuid FOR UPDATE`;
    const sighting = await tx.sighting.findUnique({ where: { id: sightingId } });
    if (sighting?.status !== 'ACTIVE') throw new AppError('SIGHTING_NOT_AVAILABLE', 409);

    const others = await tx.match.count({
      where: { sightingId, endorsedBySighterAt: { not: null }, lostReportId: { notIn: ids } },
    });
    if (others + ids.length > MAX_ENDORSED) throw notACandidate();

    const reports = await tx.lostReport.findMany({
      where: { id: { in: ids }, status: 'OPEN' },
      orderBy: { id: 'asc' },
    });
    if (reports.length !== ids.length) throw notACandidate();

    for (const report of reports) await this.link(tx, sighting, report);
  }

  /**
   * One report the finder recognises. Only a pair the rules would offer them can be
   * linked: otherwise anyone could interrupt any owner.
   */
  private async link(tx: Tx, sighting: Sighting, report: LostReport): Promise<void> {
    const lost = reportSubject(report);
    const seen = sightingSubject(sighting);
    const { ownerUserId } = report;
    if (!lost || !seen || !ownerUserId || sighting.authorUserId === ownerUserId) {
      throw notACandidate();
    }
    const result = scoreMatch(lost, seen);
    const key = { sightingId: sighting.id, lostReportId: report.id };
    const known = await tx.match.findUnique({ where: { sightingId_lostReportId: key } });
    // The pair written from the page of the report was judged when it was made.
    const fromItsPage = known?.origin === 'LINKED_FROM_PUBLIC_PAGE';
    if (!fromItsPage && !canBeBornLinked(hardFilters(lost, seen), result)) throw notACandidate();

    const endorsedBySighterAt = known?.endorsedBySighterAt ?? new Date();
    const { explanation, ...numbers } = storedScore(result);
    const match = await tx.match.upsert({
      where: { sightingId_lostReportId: key },
      create: {
        ...key,
        origin: 'PROPOSED_BY_SIGHTER',
        endorsedBySighterAt,
        ...numbers,
        explanation: { ...explanation },
      },
      update: { endorsedBySighterAt },
    });
    // An owner who has already said no is not interrupted again.
    if (match.status === 'PENDING' || match.status === 'UNSURE') {
      await alertOwner(tx, this.notifications, 'SIGHTING_LINKED', { ownerUserId, ...key });
    }
  }

  /** Changes the state and writes it down in the history. */
  private async move(
    tx: Tx,
    match: Owned,
    data: { status: MatchStatus; statusBeforeBlock: MatchStatus | null; holdsSighting?: boolean },
  ): Promise<void> {
    await tx.match.update({ where: { id: match.id }, data });
    await logDecision(tx, match, data.status);
  }
}
