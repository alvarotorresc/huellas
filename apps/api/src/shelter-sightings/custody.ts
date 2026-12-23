// What a shelter holds: the profile of an animal it made and nobody adopted yet.
// The owner comes first, whatever the shelter had started doing with it.
import { Inject, Injectable } from '@nestjs/common';
import { ANIMAL_PORT } from '../common/ports/animal.port.js';
import type { AnimalPort } from '../common/ports/animal.port.js';
import { NOTIFICATION_PORT } from '../common/ports/notification.port.js';
import type { NotificationPort } from '../common/ports/notification.port.js';
import type { ShelterCustody } from '../common/ports/shelter-custody.port.js';
import type { Tx } from '../common/ports/tx.js';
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

  async ownerAppeared(tx: Tx, sightingId: string, ownerAnimalId: string): Promise<boolean> {
    const sighting = await tx.sighting.findUniqueOrThrow({
      where: { id: sightingId },
      select: { shelterId: true, animal: { select: { id: true, shelterId: true, status: true } } },
    });
    const { shelterId, animal } = sighting;
    if (!shelterId || !animal || animal.id === ownerAnimalId) return false;
    if (animal.shelterId !== shelterId || !HELD.includes(animal.status)) return false;

    await this.animals.setStatus(tx, animal.id, 'RECLAIMED', 'SYSTEM');
    await this.notifications.notify(tx, {
      key: 'SHELTER_ANIMAL_RECLAIMED',
      recipient: { shelterId },
      entity: { type: 'ANIMAL', id: animal.id },
    });
    return true;
  }
}
