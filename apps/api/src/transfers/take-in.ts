// A sighting passes to a shelter: the same sighting, with its photos, date, place
// and matches. From now on the shelter answers for it at its public contact, and
// whoever brought the animal can no longer change it.
import { Inject, Injectable } from '@nestjs/common';
import { ANIMAL_PORT } from '../common/ports/animal.port.js';
import type { AnimalPort } from '../common/ports/animal.port.js';
import { MATCH_PORT } from '../common/ports/match.port.js';
import type { MatchPort } from '../common/ports/match.port.js';
import { NOTIFICATION_PORT } from '../common/ports/notification.port.js';
import type { NotificationPort } from '../common/ports/notification.port.js';
import type { Tx } from '../common/ports/tx.js';
import type { LostReport } from '../generated/prisma/client.js';
import { sameChip, tellShelter } from '../matches/shelter-claims.js';

@Injectable()
export class TakeIn {
  constructor(
    @Inject(ANIMAL_PORT) private readonly animals: AnimalPort,
    @Inject(NOTIFICATION_PORT) private readonly notifications: NotificationPort,
    @Inject(MATCH_PORT) private readonly matches: MatchPort,
  ) {}

  /** The caller holds the shelter and the sighting. */
  async sighting(tx: Tx, sightingId: string, shelterId: string): Promise<void> {
    await tx.sighting.update({
      where: { id: sightingId },
      data: {
        shelterId,
        inCustody: true,
        currentLocation: 'SHELTER',
        custodyCheckSentAt: null,
      },
    });
    const sighting = await tx.sighting.findUniqueOrThrow({
      where: { id: sightingId },
      select: {
        matches: {
          where: { status: 'ACCEPTED' },
          select: { id: true, holdsSighting: true, lostReportId: true, lostReport: true },
        },
      },
    });
    await this.turnIntoClaim(tx, sightingId, shelterId, sighting.matches);
    await tx.magicLink.updateMany({
      where: { sightingId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    // Nothing is left to ask: the contact of a shelter is public.
    await tx.contactRequest.deleteMany({
      where: { match: { sightingId }, status: { not: 'GRANTED' } },
    });

    // An animal nobody has claimed gets its profile now. A claimed one has one.
    const { animalId: claimed } = await tx.sighting.findUniqueOrThrow({
      where: { id: sightingId },
      select: { animalId: true },
    });
    if (!claimed) {
      const animalId = await this.animals.createFromSighting(tx, sightingId, shelterId);
      await tx.sighting.update({ where: { id: sightingId }, data: { animalId } });
    }
    for (const { lostReportId, lostReport } of sighting.matches) {
      if (!lostReport.ownerUserId) continue;
      // The contact they were given no longer leads to the animal.
      await this.notifications.notify(tx, {
        key: 'ANIMAL_NOW_AT_SHELTER',
        recipient: { userId: lostReport.ownerUserId },
        entity: { type: 'SIGHTING', id: sightingId },
        occurrence: shelterId,
        params: { lostReportId, shelterId },
      });
    }
  }

  /**
   * What a shelter holds is confirmed by nobody else: an owner who had taken it
   * before is now asking the shelter for it, which says yes or no.
   */
  private async turnIntoClaim(
    tx: Tx,
    sightingId: string,
    shelterId: string,
    accepted: {
      id: string;
      holdsSighting: boolean;
      lostReportId: string;
      lostReport: LostReport;
    }[],
  ): Promise<void> {
    const sighting = await tx.sighting.findUniqueOrThrow({ where: { id: sightingId } });
    for (const { id, holdsSighting, lostReportId, lostReport } of accepted) {
      await tx.shelterClaim.upsert({ where: { matchId: id }, update: {}, create: { matchId: id } });
      if (holdsSighting) {
        await tx.match.update({ where: { id }, data: { holdsSighting: false } });
        await this.matches.release(tx, sightingId, lostReport.animalId);
      }
      const variant = sameChip(lostReport, sighting) ? 'chip' : 'plain';
      const subject = { matchId: id, shelterId, sightingId, lostReportId };
      await tellShelter(tx, this.notifications, subject, variant);
    }
  }
}
