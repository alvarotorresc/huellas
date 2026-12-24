// Animals that are in a shelter's name and that somebody has to decide about: those
// of a revoked shelter, one by one, those a shelter recorded on its own for whoever
// it could not reach, and those it closed after a false claim. Nothing here happens
// by itself.
import type { CaseAction } from '@huellas/shared';
import { Inject, Injectable } from '@nestjs/common';
import { AppError } from '../common/app-error.js';
import { MATCH_PORT } from '../common/ports/match.port.js';
import type { MatchPort } from '../common/ports/match.port.js';
import { NOTIFICATION_PORT } from '../common/ports/notification.port.js';
import type { NotificationPort } from '../common/ports/notification.port.js';
import type { Tx } from '../common/ports/tx.js';
import type { Sighting } from '../generated/prisma/client.js';
import { isOperating, SHELTER_WITH_VERIFICATION } from '../shelters/shelter-access.js';
import { tellHowItEnded } from '../transfers/transfer-notices.js';

export type CustodyKind = 'HELD_SIGHTING' | 'HANDOVER';

const gone = () => new AppError('INVALID_TRANSITION', 409);

@Injectable()
export class CustodyReview {
  constructor(
    @Inject(NOTIFICATION_PORT) private readonly notifications: NotificationPort,
    @Inject(MATCH_PORT) private readonly matches: MatchPort,
  ) {}

  /**
   * A shelter said yes to somebody who lied, and closed the sighting. It goes back
   * to the shelter as it was before that yes, profile included, and the claim is
   * refused, so that the same account is not heard about this animal again. Returns
   * the match of the claim.
   */
  async reopen(tx: Tx, adminUserId: string, sightingId: string): Promise<string> {
    await this.lockClaimed(tx, sightingId);
    const claim = await this.claimToTakeBack(tx, sightingId);
    if (!claim) {
      const known = await tx.sighting.count({ where: { id: sightingId } });
      throw known ? gone() : new AppError('NOT_FOUND', 404);
    }

    if (!(await this.canTakeBack(tx, sightingId))) {
      throw new AppError('SHELTER_NOT_AVAILABLE', 409);
    }

    const { matchId, match } = claim;
    // First, so that whoever was waiting behind can be given their place back.
    await tx.match.updateMany({
      where: { id: matchId, status: { in: ['ACCEPTED', 'CLOSED'] } },
      data: { holdsSighting: false },
    });
    // While the yes still stands, which is what lets the database open it again.
    await tx.sighting.update({
      where: { id: sightingId },
      data: { status: 'ACTIVE', closedAt: null, closeCause: null },
    });
    // Undoes the yes: the profile, whoever was waiting and what the shelter hears.
    await this.matches.release(tx, sightingId, match.lostReport.animalId, { putAway: true });
    const refused = {
      status: 'REJECTED' as const,
      resolvedAt: new Date(),
      resolvedByUserId: adminUserId,
    };
    await tx.shelterClaim.upsert({
      where: { matchId },
      update: refused,
      create: { ...refused, matchId },
    });
    return matchId;
  }

  /** A shelter that cannot act or be seen is not given an animal to answer for. */
  async canTakeBack(tx: Tx, sightingId: string): Promise<boolean> {
    const shelter = await tx.shelter.findFirst({
      where: { sightings: { some: { id: sightingId } } },
      include: SHELTER_WITH_VERIFICATION,
    });
    return shelter !== null && isOperating(shelter);
  }

  /** The yes on which a shelter closed this sighting, if that is how it ended. */
  claimToTakeBack(tx: Tx, sightingId: string) {
    return tx.shelterClaim.findFirst({
      where: {
        status: 'ACCEPTED',
        match: {
          sightingId,
          sighting: { status: 'CLOSED', closeCause: 'AUTHOR', shelterId: { not: null } },
        },
      },
      include: { match: { include: { lostReport: { select: { animalId: true } } } } },
    });
  }

  /** The accounts, the reports and the sighting, in the order decisions take them. */
  private async lockClaimed(tx: Tx, sightingId: string): Promise<void> {
    await tx.$queryRaw`
      SELECT 1 FROM users WHERE id IN (
        SELECT r.owner_user_id FROM matches m JOIN lost_reports r ON r.id = m.lost_report_id
        WHERE m.sighting_id = ${sightingId}::uuid
      ) ORDER BY id FOR SHARE`;
    await tx.$queryRaw`
      SELECT 1 FROM shelters
      WHERE id = (SELECT shelter_id FROM sightings WHERE id = ${sightingId}::uuid) FOR SHARE`;
    await tx.$queryRaw`
      SELECT 1 FROM lost_reports
      WHERE id IN (SELECT lost_report_id FROM matches WHERE sighting_id = ${sightingId}::uuid)
      ORDER BY id FOR SHARE`;
    await tx.$queryRaw`SELECT 1 FROM sightings WHERE id = ${sightingId}::uuid FOR UPDATE`;
  }

  async resolve(tx: Tx, kind: CustodyKind, sightingId: string, action: CaseAction) {
    const sighting = await this.lock(tx, sightingId);
    const live = sighting.status === 'ACTIVE' || sighting.status === 'CONFIRMED';
    const shelterId = sighting.shelterId!;
    const revoked = await tx.verificationRequest.count({
      where: { shelterId, status: 'REVOKED' },
    });
    const unreviewed = {
      sightingId,
      toShelterId: shelterId,
      handedOverByNote: { not: null },
      reviewedAt: null,
    };
    // It has to be the kind of case it says it is, and still waiting.
    if (kind === 'HELD_SIGHTING') {
      if (!revoked || !live) throw gone();
    } else if (
      (revoked && live) ||
      sighting.status === 'WITHDRAWN' ||
      !(await tx.transfer.count({ where: unreviewed }))
    ) {
      throw gone();
    }
    // One that ended otherwise, such as with its adoption, can only be noted.
    const closedByShelter = sighting.status === 'CLOSED' && sighting.closeCause === 'AUTHOR';
    if (action === 'REACTIVATE' && !live && !closedByShelter) throw gone();
    await tx.transfer.updateMany({ where: unreviewed, data: { reviewedAt: new Date() } });

    if (action === 'CLOSE') return this.close(tx, sightingId);
    if (action === 'RETURN') return this.giveBack(tx, sighting);
    if (action === 'REACTIVATE') return this.reactivate(tx, sighting);
  }

  private async close(tx: Tx, id: string): Promise<void> {
    await tx.sighting.update({
      where: { id },
      data: { status: 'CLOSED', closedAt: new Date(), closeCause: 'ADMIN' },
    });
  }

  /** To whoever brought the animal, if they asked for the transfer themselves. */
  private async giveBack(tx: Tx, { id, shelterId }: Sighting): Promise<void> {
    const transfer = await tx.transfer.findFirst({
      where: {
        sightingId: id,
        toShelterId: shelterId,
        status: 'ACCEPTED',
        handedOverByNote: null,
      },
    });
    const reachable = await tx.sightingContact.count({ where: { sightingId: id } });
    if (!transfer || !reachable) throw gone();

    await this.detachProfile(tx, id, shelterId!);
    await tx.sighting.update({
      where: { id },
      data: {
        shelterId: null,
        authorUserId: transfer.fromUserId,
        currentLocation: 'HOME',
        expiryAnchorAt: new Date(),
        custodyCheckSentAt: null,
      },
    });
    // The link they had stopped working when the shelter took the animal in.
    if (!transfer.fromUserId) {
      await tx.magicLink.updateMany({
        where: { sightingId: id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await tx.magicLink.create({ data: { sightingId: id } });
    }
    await tellHowItEnded(tx, this.notifications, transfer, 'returned');
  }

  /** As a sighting of nobody in particular: the animal is still being looked for. */
  private async reactivate(tx: Tx, { id, shelterId, status }: Sighting): Promise<void> {
    // One the shelter published itself stops being any member's.
    const brought = await tx.transfer.count({
      where: { sightingId: id, toShelterId: shelterId, status: 'ACCEPTED' },
    });
    await this.detachProfile(tx, id, shelterId!);
    await tx.sighting.update({
      where: { id },
      data: {
        ...(status === 'CLOSED' && { status: 'ACTIVE', closedAt: null, closeCause: null }),
        shelterId: null,
        inCustody: false,
        currentLocation: null,
        expiryAnchorAt: new Date(),
        ...(!brought && { authorUserId: null }),
      },
    });
  }

  /** The profile the shelter made stays with the shelter, out of the sighting. */
  private async detachProfile(tx: Tx, sightingId: string, shelterId: string): Promise<void> {
    // Nobody is left to answer what was being asked of the shelter.
    await tx.shelterClaim.deleteMany({ where: { match: { sightingId } } });
    // Nor the one it sent home on closing, which belongs to nobody.
    await tx.sighting.updateMany({
      where: { id: sightingId, animal: { OR: [{ shelterId }, { owners: { none: {} } }] } },
      data: { animalId: null },
    });
  }

  private async lock(tx: Tx, id: string): Promise<Sighting> {
    await tx.$queryRaw`
      SELECT 1 FROM users
      WHERE id = (SELECT author_user_id FROM sightings WHERE id = ${id}::uuid) FOR SHARE`;
    await tx.$queryRaw`
      SELECT 1 FROM shelters
      WHERE id = (SELECT shelter_id FROM sightings WHERE id = ${id}::uuid) FOR SHARE`;
    await tx.$queryRaw`SELECT 1 FROM sightings WHERE id = ${id}::uuid FOR UPDATE`;
    const sighting = await tx.sighting.findUnique({ where: { id } });
    if (!sighting?.shelterId) throw gone();
    return sighting;
  }
}
