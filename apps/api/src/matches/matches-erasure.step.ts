import { Inject, Injectable } from '@nestjs/common';
import { sightingsOfAccount } from '../common/account-sightings.js';
import { CONTACT_CRYPTO } from '../common/ports/contact-crypto.port.js';
import type { ContactCrypto } from '../common/ports/contact-crypto.port.js';
import { ErasureStepProvider } from '../common/ports/erasure-step.port.js';
import type { ErasureStep } from '../common/ports/erasure-step.port.js';
import type { Tx } from '../common/ports/tx.js';

/**
 * Deleting an account removes the record of the contacts it read and of those
 * read from its sightings, and takes its name off the history of its decisions.
 */
@ErasureStepProvider()
@Injectable()
export class MatchesErasureStep implements ErasureStep {
  // Before the sightings are made anonymous, while they still say who wrote them.
  readonly order = 45;

  constructor(@Inject(CONTACT_CRYPTO) private readonly crypto: ContactCrypto) {}

  async erase(tx: Tx, userId: string): Promise<void> {
    const theirs = await sightingsOfAccount(tx, this.crypto, userId);
    await tx.contactReveal.deleteMany({
      where: { OR: [{ revealedByUserId: userId }, { sighting: theirs }] },
    });
    await tx.matchDecision.updateMany({
      where: { actorUserId: userId },
      data: { actorUserId: null },
    });
  }
}
