import { Injectable } from '@nestjs/common';
import { ErasureStepProvider } from '../common/ports/erasure-step.port.js';
import type { ErasureStep } from '../common/ports/erasure-step.port.js';
import type { Tx } from '../common/ports/tx.js';
import { KnownDevices } from './known-device.service.js';

/** Last step: nothing is left to sign in with, and the account keeps no identity. */
@ErasureStepProvider()
@Injectable()
export class AuthErasureStep implements ErasureStep {
  readonly order = 100;

  constructor(private readonly devices: KnownDevices) {}

  async erase(tx: Tx, userId: string): Promise<void> {
    const { email } = await tx.user.findUniqueOrThrow({
      where: { id: userId },
      select: { email: true },
    });
    await tx.authChallenge.deleteMany({
      where: { OR: [{ userId }, ...(email ? [{ email }] : [])] },
    });
    if (email) await this.devices.forget(email, null, tx);
    await tx.deviceSession.deleteMany({ where: { userId } });
    await tx.adminSecondFactor.deleteMany({ where: { userId } });
    await tx.user.update({
      where: { id: userId },
      data: {
        status: 'DELETED',
        email: null,
        emailVerifiedAt: null,
        googleSubject: null,
        isAdmin: false,
        deletedAt: new Date(),
      },
    });
  }
}
