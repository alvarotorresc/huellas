import { Injectable } from '@nestjs/common';
import { ErasureStepProvider } from '../common/ports/erasure-step.port.js';
import type { ErasureStep } from '../common/ports/erasure-step.port.js';
import type { Tx } from '../common/ports/tx.js';

/**
 * Deleting an account takes its name off the history of its decisions and off the
 * record of the contacts it read and asked for. The record itself stays, with a
 * keyed hash of the address, until the retention clock removes it.
 */
@ErasureStepProvider()
@Injectable()
export class MatchesErasureStep implements ErasureStep {
  readonly order = 45;

  async erase(tx: Tx, userId: string): Promise<void> {
    await tx.contactReveal.updateMany({
      where: { revealedByUserId: userId },
      data: { revealedByUserId: null },
    });
    await tx.contactRequest.updateMany({
      where: { requestedByUserId: userId },
      data: { requestedByUserId: null },
    });
    await tx.matchDecision.updateMany({
      where: { actorUserId: userId },
      data: { actorUserId: null },
    });
  }
}
