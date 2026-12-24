// What deleting an account takes from its transfers. An animal it brought to a
// shelter stays there, and nothing of who brought it does: neither how to reach
// them nor what they wrote and photographed, which may show their home.
import { Inject, Injectable } from '@nestjs/common';
import { sightingsOfAccount } from '../common/account-sightings.js';
import { removePhotos } from '../common/photos/photo-rows.js';
import { CONTACT_CRYPTO } from '../common/ports/contact-crypto.port.js';
import type { ContactCrypto } from '../common/ports/contact-crypto.port.js';
import { ErasureStepProvider } from '../common/ports/erasure-step.port.js';
import type { ErasureStep } from '../common/ports/erasure-step.port.js';
import type { Tx } from '../common/ports/tx.js';
import type { Prisma, Sighting } from '../generated/prisma/client.js';

type Brought = Sighting & { photos: { storageKey: string }[] };

/** Before the sightings are emptied, which is what tells which ones are theirs. */
@ErasureStepProvider()
@Injectable()
export class TransfersErasureStep implements ErasureStep {
  readonly order = 45;

  constructor(@Inject(CONTACT_CRYPTO) private readonly crypto: ContactCrypto) {}

  async erase(tx: Tx, userId: string): Promise<void> {
    const brought: Prisma.SightingWhereInput[] = [{ transfers: { some: { fromUserId: userId } } }];
    const user = await tx.user.findUnique({
      where: { id: userId },
      select: { email: true, emailVerifiedAt: true },
    });
    if (user?.email && user.emailVerifiedAt) {
      // Also what they brought before having an account, with their proven address.
      brought.push({
        transfers: { some: {} },
        contact: { emailDigest: this.crypto.digest(user.email) },
      });
    }
    const theirs = await tx.sighting.findMany({
      where: { OR: [await sightingsOfAccount(tx, this.crypto, userId), ...brought] },
      select: { id: true },
    });
    const ids = theirs.map((sighting) => sighting.id);
    // Sightings before transfers, as every answer to one does.
    await tx.$queryRaw`
      SELECT id FROM sightings WHERE id = ANY(${ids}::uuid[]) ORDER BY id FOR UPDATE`;

    await tx.transfer.updateMany({
      where: { kind: 'SIGHTING', status: 'REQUESTED', sightingId: { in: ids } },
      data: { status: 'EXPIRED', resolvedAt: new Date() },
    });

    const held = await tx.sighting.findMany({
      where: { id: { in: ids }, shelterId: { not: null }, OR: brought },
      include: { photos: { select: { storageKey: true } } },
    });
    for (const sighting of held) await this.strip(tx, sighting);
    await tx.transfer.updateMany({ where: { fromUserId: userId }, data: { fromUserId: null } });
  }

  /**
   * What a profile made from the sighting copied and nobody has rewritten since.
   * Such a profile is told by the pictures it shares, or by having no owner.
   */
  private async stripCopies(tx: Tx, sighting: Brought): Promise<void> {
    const { animalId, marksNote, chipNumber, photos } = sighting;
    const keys = photos.map((photo) => photo.storageKey);
    const copies: Prisma.AnimalWhereInput = {
      OR: [
        { photos: { some: { storageKey: { in: keys } } } },
        ...(animalId ? [{ id: animalId, owners: { none: {} } }] : []),
      ],
    };
    if (marksNote) {
      await tx.animal.updateMany({
        where: { AND: [copies, { marksNote }] },
        data: { marksNote: null },
      });
    }
    if (chipNumber) {
      await tx.animal.updateMany({
        where: { AND: [copies, { chipNumber }] },
        data: { chipNumber: null },
      });
    }
  }

  /**
   * The files of the photos go with the clean-up of orphan files, once no row,
   * here or in a profile that copied them, is left to use them.
   */
  private async strip(tx: Tx, sighting: Brought): Promise<void> {
    const { id, publicLat, publicLng, photos } = sighting;
    await tx.sightingContact.deleteMany({ where: { sightingId: id } });
    await this.stripCopies(tx, sighting);
    await removePhotos(tx, { storageKey: { in: photos.map((photo) => photo.storageKey) } });
    // The place stays as published: the exact one may be their doorstep.
    await tx.sighting.update({
      where: { id },
      data: {
        exactLat: publicLat,
        exactLng: publicLng,
        comment: null,
        marksNote: null,
        chipNumber: null,
        areaLabel: null,
      },
    });
  }
}
