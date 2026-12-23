// What deleting an account takes from its transfers. An animal it brought to a
// shelter stays there, and nothing of who brought it does.
import { Inject, Injectable } from '@nestjs/common';
import { sightingsOfAccount } from '../common/account-sightings.js';
import { CONTACT_CRYPTO } from '../common/ports/contact-crypto.port.js';
import type { ContactCrypto } from '../common/ports/contact-crypto.port.js';
import { ErasureStepProvider } from '../common/ports/erasure-step.port.js';
import type { ErasureStep } from '../common/ports/erasure-step.port.js';
import type { Tx } from '../common/ports/tx.js';
import type { Prisma } from '../generated/prisma/client.js';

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
      select: { id: true, publicLat: true, publicLng: true },
    });
    for (const { id, publicLat, publicLng } of held) {
      await tx.sightingContact.deleteMany({ where: { sightingId: id } });
      // The place stays as published: the exact one may be their doorstep.
      await tx.sighting.update({
        where: { id },
        data: { exactLat: publicLat, exactLng: publicLng },
      });
    }
    await tx.transfer.updateMany({ where: { fromUserId: userId }, data: { fromUserId: null } });
  }
}
