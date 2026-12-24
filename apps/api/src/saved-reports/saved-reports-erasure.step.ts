import { Injectable } from '@nestjs/common';
import { ErasureStepProvider } from '../common/ports/erasure-step.port.js';
import type { ErasureStep } from '../common/ports/erasure-step.port.js';
import type { Tx } from '../common/ports/tx.js';

@ErasureStepProvider()
@Injectable()
export class SavedReportsErasureStep implements ErasureStep {
  readonly order = 80;

  async erase(tx: Tx, userId: string): Promise<void> {
    await tx.savedReport.deleteMany({ where: { userId } });
  }
}
