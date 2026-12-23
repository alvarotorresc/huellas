// What somebody asked about an adoption goes with their account, sent with it or
// with its address.
import { Injectable } from '@nestjs/common';
import { ErasureStepProvider } from '../common/ports/erasure-step.port.js';
import type { ErasureStep } from '../common/ports/erasure-step.port.js';
import type { Tx } from '../common/ports/tx.js';

@ErasureStepProvider()
@Injectable()
export class AdoptionErasureStep implements ErasureStep {
  readonly order = 80;

  async erase(tx: Tx, userId: string): Promise<void> {
    const user = await tx.user.findUnique({
      where: { id: userId },
      select: { email: true, emailVerifiedAt: true },
    });
    await tx.adoptionInterest.deleteMany({
      where: {
        OR: [{ userId }, ...(user?.email && user.emailVerifiedAt ? [{ email: user.email }] : [])],
      },
    });
  }
}
