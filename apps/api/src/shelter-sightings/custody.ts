// What a shelter holds: the profile of an animal it made and nobody adopted yet.
// The owner comes first, whatever the shelter had started doing with it.
import { Inject, Injectable } from '@nestjs/common';
import { ANIMAL_PORT } from '../common/ports/animal.port.js';
import type { AnimalPort } from '../common/ports/animal.port.js';
import { NOTIFICATION_PORT } from '../common/ports/notification.port.js';
import type { NotificationPort } from '../common/ports/notification.port.js';
import type { ShelterCustody } from '../common/ports/shelter-custody.port.js';
import type { Tx } from '../common/ports/tx.js';
import { tellShelter, undoneYes } from '../matches/shelter-claims.js';
import type { AnimalStatus } from '../generated/prisma/client.js';

/** In the shelter's hands: taken in or offered, and not handed to anybody yet. */
export const HELD: readonly AnimalStatus[] = [
  'AT_SHELTER',
  'ADOPTION_AVAILABLE',
  'ADOPTION_RESERVED',
];

@Injectable()
export class ShelterCustodyService implements ShelterCustody {
  constructor(
    @Inject(ANIMAL_PORT) private readonly animals: AnimalPort,
    @Inject(NOTIFICATION_PORT) private readonly notifications: NotificationPort,
  ) {}

  async ownerConfirmed(tx: Tx, matchId: string, ownerAnimalId: string): Promise<void> {
    const { sighting } = await tx.match.findUniqueOrThrow({
      where: { id: matchId },
      select: {
        sighting: {
          select: {
            id: true,
            shelterId: true,
            animal: { select: { id: true, shelterId: true, status: true } },
          },
        },
      },
    });
    const { id: sightingId, shelterId, animal } = sighting;
    const held =
      animal !== null &&
      animal.id !== ownerAnimalId &&
      animal.shelterId === shelterId &&
      HELD.includes(animal.status);

    await tx.shelterClaim.update({
      where: { matchId },
      data: {
        restoreAnimalId: animal?.id ?? null,
        restoreAnimalStatus: held ? animal.status : null,
      },
    });
    // From now on the sighting is known to be of the animal of the owner.
    await tx.sighting.update({
      where: { id: sightingId },
      data: {
        status: 'CONFIRMED',
        animalId: held ? ownerAnimalId : (animal?.id ?? ownerAnimalId),
      },
    });
    if (!held) return;
    await this.animals.setStatus(tx, animal.id, 'RECLAIMED', 'SYSTEM');
    await this.notifications.notify(tx, {
      key: 'SHELTER_ANIMAL_RECLAIMED',
      recipient: { shelterId: shelterId! },
      entity: { type: 'ANIMAL', id: animal.id },
      occurrence: `${Date.now()}`,
    });
  }

  async confirmationUndone(
    tx: Tx,
    sightingId: string,
    ownerAnimalId: string,
    { byShelter = false } = {},
  ): Promise<string | null | undefined> {
    const claim = await tx.shelterClaim.findFirst({
      where: { status: 'ACCEPTED', match: { sightingId, lostReport: { animalId: ownerAnimalId } } },
      include: {
        restoreAnimal: true,
        match: { select: { lostReportId: true, sighting: { select: { shelterId: true } } } },
      },
    });
    if (!claim) return undefined;

    const { restoreAnimal: animal, restoreAnimalStatus: before } = claim;
    if (before && animal?.status === 'RECLAIMED' && !animal.anonymizedAt) {
      // A listing taken down meanwhile is not offered again.
      const offered = before !== 'AT_SHELTER' && animal.withdrawnAt === null;
      await this.animals.setStatus(tx, animal.id, offered ? before : 'AT_SHELTER', 'SYSTEM');
    }
    const { shelterId } = claim.match.sighting;
    if (!byShelter && shelterId) {
      const { matchId, match, resolvedAt } = claim;
      const subject = { matchId, shelterId, sightingId, lostReportId: match.lostReportId };
      await tellShelter(tx, this.notifications, subject, 'withdrawn', undoneYes(resolvedAt!));
    }
    await tx.shelterClaim.delete({ where: { matchId: claim.matchId } });
    return claim.restoreAnimalId;
  }
}
