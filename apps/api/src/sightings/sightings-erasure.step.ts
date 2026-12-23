import { Injectable } from '@nestjs/common';
import { removePhotos } from '../common/photos/photo-rows.js';
import { ErasureStepProvider } from '../common/ports/erasure-step.port.js';
import type { ErasureStep } from '../common/ports/erasure-step.port.js';
import type { Tx } from '../common/ports/tx.js';

/**
 * Deleting an account leaves its sightings behind, so that what other owners
 * decided about them still stands, but with nothing that leads back to the person.
 * What a shelter published belongs to the shelter and only loses its author. The
 * files of the removed photos go with the clean-up of orphan files.
 */
@ErasureStepProvider()
@Injectable()
export class SightingsErasureStep implements ErasureStep {
  readonly order = 50;

  async erase(tx: Tx, userId: string): Promise<void> {
    const own = { sighting: { authorUserId: userId, shelterId: null } };
    await tx.sightingContact.deleteMany({ where: own });
    await removePhotos(tx, own);
    await tx.magicLink.updateMany({
      where: { ...own, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await tx.sighting.updateMany({
      where: { authorUserId: userId, shelterId: null },
      data: {
        anonymizedAt: new Date(),
        authorUserId: null,
        comment: null,
        marksNote: null,
        chipNumber: null,
        areaLabel: null,
        exactLat: null,
        exactLng: null,
      },
    });
    await tx.sighting.updateMany({ where: { authorUserId: userId }, data: { authorUserId: null } });
  }
}
