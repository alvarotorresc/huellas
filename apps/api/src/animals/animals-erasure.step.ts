import { Injectable } from '@nestjs/common';
import { ErasureStepProvider } from '../common/ports/erasure-step.port.js';
import type { ErasureStep } from '../common/ports/erasure-step.port.js';
import type { Tx } from '../common/ports/tx.js';
import { anonymizeAnimal, lockAnimal } from './animal-records.js';

/**
 * Deleting an account leaves its animals behind without personal data. Their
 * reports are the business of an earlier step, and the files of the removed photos
 * go with the clean-up of orphan files, after the commit.
 */
@ErasureStepProvider()
@Injectable()
export class AnimalsErasureStep implements ErasureStep {
  readonly order = 40;

  async erase(tx: Tx, userId: string): Promise<void> {
    const owned = await tx.animalOwner.findMany({
      where: { userId },
      select: { animalId: true, animal: { select: { owners: { select: { userId: true } } } } },
    });

    for (const { animalId, animal } of owned) {
      await lockAnimal(tx, animalId);
      // An animal that somebody else also owns stays as it is for them.
      if (animal.owners.length > 1) {
        await tx.animalOwner.delete({ where: { animalId_userId: { animalId, userId } } });
      } else {
        await anonymizeAnimal(tx, animalId);
      }
    }
  }
}
