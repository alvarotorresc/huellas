// What the owner of a report does about an animal a shelter holds: ask for it, or
// stop asking. The shelter has the animal in front of it, so it is who answers.
import { compareChips } from '@huellas/shared';
import { Inject, Injectable } from '@nestjs/common';
import { NOTIFICATION_PORT } from '../common/ports/notification.port.js';
import type { NotificationPort } from '../common/ports/notification.port.js';
import type { Tx } from '../common/ports/tx.js';
import type { LostReport, Sighting } from '../generated/prisma/client.js';
import { reportSubject, sightingSubject } from '../matching/subjects.js';
import type { MatchInContext } from './match-access.js';

/** A claim, as whoever has to write to the shelter about it knows it. */
export interface ClaimSubject {
  matchId: string;
  shelterId: string;
  sightingId: string;
  lostReportId: string;
}

/**
 * Writes to the shelter about a claim, once for each `about`. A yes that stops
 * holding is told once, whichever way it came to be undone.
 */
export function tellShelter(
  tx: Tx,
  notifications: NotificationPort,
  { matchId, shelterId, sightingId, lostReportId }: ClaimSubject,
  variant: 'plain' | 'chip' | 'withdrawn',
  about: string = variant,
): Promise<void> {
  return notifications.notify(tx, {
    key: 'SHELTER_CLAIM_REQUESTED',
    recipient: { shelterId },
    entity: { type: 'SIGHTING', id: sightingId },
    occurrence: `${matchId}:${about}`,
    params: { lostReportId, variant },
  });
}

/** Tells the undoing of one yes apart from the next one of the same claim. */
export const undoneYes = (resolvedAt: Date) => `withdrawn:${resolvedAt.getTime()}`;

/** Whoever knows the whole chip number of the animal has its papers. */
export function sameChip(report: LostReport, sighting: Sighting): boolean {
  const lost = reportSubject(report);
  const seen = sightingSubject(sighting);
  return Boolean(lost && seen && compareChips(lost, seen) === 'SAME');
}

@Injectable()
export class ShelterClaims {
  constructor(@Inject(NOTIFICATION_PORT) private readonly notifications: NotificationPort) {}

  /**
   * Records the claim, once the match says it is theirs without taking the
   * sighting. A no the account already got for this animal stands, and the shelter
   * is not asked again, from this report or any other.
   */
  async open(tx: Tx, userId: string, match: MatchInContext): Promise<void> {
    const { id: matchId, sightingId, sighting } = match;
    const refused = await this.standingNo(tx, userId, sightingId);
    const claim = await tx.shelterClaim.upsert({
      where: { matchId },
      update: {},
      create: {
        matchId,
        ...(refused && {
          status: refused.status,
          resolvedAt: refused.resolvedAt,
          resolvedByUserId: refused.resolvedByUserId,
        }),
      },
    });
    if (claim.status !== 'REQUESTED') return;
    const variant = sameChip(match.lostReport, sighting) ? 'chip' : 'plain';
    await tellShelter(tx, this.notifications, subjectOf(match), variant);
  }

  /**
   * The no this account already got about this animal. Taking a yes back from a
   * report that was closed as found through it is not one: it says the animal is
   * still with the shelter, which has to hear if that family loses it again.
   */
  private async standingNo(tx: Tx, userId: string, sightingId: string) {
    const refusals = await tx.shelterClaim.findMany({
      where: { status: 'REJECTED', match: { sightingId, lostReport: { ownerUserId: userId } } },
      include: {
        resolvedBy: { select: { isAdmin: true } },
        match: { select: { lostReport: { select: { resolvingMatchId: true } } } },
      },
    });
    return refusals.find(
      // What the administration refused stands whatever was done with the report.
      ({ matchId, resolvedBy, match }) =>
        resolvedBy?.isAdmin || match.lostReport.resolvingMatchId !== matchId,
    );
  }

  /**
   * The owner no longer says it is theirs. A claim still waiting is gone, a no is
   * kept, and a shelter that had already said yes hears about it.
   */
  async withdraw(tx: Tx, match: MatchInContext): Promise<void> {
    const claim = match.shelterClaim;
    if (claim?.status === 'ACCEPTED') {
      const about = undoneYes(claim.resolvedAt!);
      await tellShelter(tx, this.notifications, subjectOf(match), 'withdrawn', about);
    }
    await tx.shelterClaim.deleteMany({ where: { matchId: match.id, status: 'REQUESTED' } });
  }
}

const subjectOf = ({ id, sightingId, lostReportId, sighting }: MatchInContext): ClaimSubject => ({
  matchId: id,
  shelterId: sighting.shelterId!,
  sightingId,
  lostReportId,
});
