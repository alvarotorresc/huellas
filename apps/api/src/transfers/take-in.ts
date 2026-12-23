// A sighting passes to a shelter: the same sighting, with its photos, date, place
// and matches. From now on the shelter answers for it at its public contact, and
// whoever brought the animal can no longer change it.
import { Inject, Injectable } from '@nestjs/common';
import { ANIMAL_PORT } from '../common/ports/animal.port.js';
import type { AnimalPort } from '../common/ports/animal.port.js';
import { NOTIFICATION_PORT } from '../common/ports/notification.port.js';
import type { NotificationPort } from '../common/ports/notification.port.js';
import type { Tx } from '../common/ports/tx.js';

@Injectable()
export class TakeIn {
  constructor(
    @Inject(ANIMAL_PORT) private readonly animals: AnimalPort,
    @Inject(NOTIFICATION_PORT) private readonly notifications: NotificationPort,
  ) {}

  /** The caller holds the shelter and the sighting. */
  async sighting(tx: Tx, sightingId: string, shelterId: string): Promise<void> {
    const sighting = await tx.sighting.update({
      where: { id: sightingId },
      data: {
        shelterId,
        inCustody: true,
        currentLocation: 'SHELTER',
        custodyCheckSentAt: null,
      },
      select: {
        animalId: true,
        matches: {
          where: { status: 'ACCEPTED' },
          select: { lostReportId: true, lostReport: { select: { ownerUserId: true } } },
        },
      },
    });
    await tx.magicLink.updateMany({
      where: { sightingId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    // Nothing is left to ask: the contact of a shelter is public.
    await tx.contactRequest.deleteMany({
      where: { match: { sightingId }, status: { not: 'GRANTED' } },
    });

    // An animal nobody has claimed gets its profile now. A claimed one has one.
    if (!sighting.animalId) {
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
}
