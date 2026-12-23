import { Inject, Injectable } from '@nestjs/common';
import { sightingsOfAccount } from '../common/account-sightings.js';
import { removePhotos } from '../common/photos/photo-rows.js';
import { CONTACT_CRYPTO } from '../common/ports/contact-crypto.port.js';
import type { ContactCrypto } from '../common/ports/contact-crypto.port.js';
import { ErasureStepProvider } from '../common/ports/erasure-step.port.js';
import type { ErasureStep } from '../common/ports/erasure-step.port.js';
import type { Tx } from '../common/ports/tx.js';

/**
 * Deleting an account leaves its sightings behind, so that what other owners
 * decided about them still stands, but with nothing that leads back to the person.
 * That covers what it published before existing, see `sightingsOfAccount`. What a
 * shelter published belongs to the shelter and only loses its author. The files of
 * the removed photos go with the clean-up of orphan files.
 */
@ErasureStepProvider()
@Injectable()
export class SightingsErasureStep implements ErasureStep {
  readonly order = 50;

  constructor(@Inject(CONTACT_CRYPTO) private readonly crypto: ContactCrypto) {}

  async erase(tx: Tx, userId: string): Promise<void> {
    const found = await tx.sighting.findMany({
      where: await sightingsOfAccount(tx, this.crypto, userId),
      select: { id: true },
    });
    const ids = found.map((sighting) => sighting.id);
    // Whoever is editing one of them with a link finishes first, or finds it erased.
    await tx.$queryRaw`
      SELECT id FROM sightings WHERE id = ANY(${ids}::uuid[]) ORDER BY id FOR UPDATE`;

    const own = { sightingId: { in: ids } };
    await tx.sightingContact.deleteMany({ where: own });
    await removePhotos(tx, own);
    await tx.magicLink.updateMany({
      where: { ...own, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await tx.sighting.updateMany({
      where: { id: { in: ids } },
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
