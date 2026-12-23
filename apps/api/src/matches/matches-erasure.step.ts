import { Injectable } from '@nestjs/common';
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

  async erase(tx: Tx, userId: string): Promise<void> {
    await tx.contactReveal.deleteMany({
      where: { OR: [{ revealedByUserId: userId }, { sighting: { authorUserId: userId } }] },
    });
    await tx.matchDecision.updateMany({
      where: { actorUserId: userId },
      data: { actorUserId: null },
    });
  }
}
