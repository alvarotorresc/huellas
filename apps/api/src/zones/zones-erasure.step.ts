import { Injectable } from '@nestjs/common';
import { ErasureStepProvider } from '../common/ports/erasure-step.port.js';
import type { ErasureStep } from '../common/ports/erasure-step.port.js';
import type { Tx } from '../common/ports/tx.js';

/** Where somebody lives goes with their account, and so does what was told there. */
@ErasureStepProvider()
@Injectable()
export class ZonesErasureStep implements ErasureStep {
  readonly order = 80;

  async erase(tx: Tx, userId: string): Promise<void> {
    await tx.zoneAlert.deleteMany({ where: { userId } });
    await tx.alertZone.deleteMany({ where: { userId } });
  }
}
