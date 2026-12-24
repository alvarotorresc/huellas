// What deleting an account takes from the shelters: its memberships and the
// requests nobody approved. The shelters and their animals stay.
import { Inject, Injectable } from '@nestjs/common';
import { ErasureStepProvider } from '../common/ports/erasure-step.port.js';
import type { ErasureStep } from '../common/ports/erasure-step.port.js';
import { NOTIFICATION_PORT } from '../common/ports/notification.port.js';
import type { NotificationPort } from '../common/ports/notification.port.js';
import type { Tx } from '../common/ports/tx.js';
import { freezeShelter } from './freeze.js';
import { cutOff } from './mailboxes.js';
import { lockShelter } from './shelter-access.js';

@ErasureStepProvider()
@Injectable()
export class MembershipsErasureStep implements ErasureStep {
  readonly order = 10;

  constructor(@Inject(NOTIFICATION_PORT) private readonly notifications: NotificationPort) {}

  async erase(tx: Tx, userId: string): Promise<void> {
    const { email } = await tx.user.findUniqueOrThrow({
      where: { id: userId },
      select: { email: true },
    });
    const memberships = await tx.shelterMember.findMany({
      where: { userId, status: 'ACTIVE' },
      select: { id: true, shelterId: true },
      orderBy: { shelterId: 'asc' },
    });
    for (const { id, shelterId } of memberships) {
      await lockShelter(tx, shelterId, 'UPDATE');
      await tx.shelterMember.update({
        where: { id },
        data: { status: 'REMOVED', removedAt: new Date(), userId: null },
      });
      await cutOff(tx, shelterId, userId);
      const left = await tx.shelterMember.count({ where: { shelterId, status: 'ACTIVE' } });
      if (left === 0) await freezeShelter(tx, this.notifications, shelterId);
    }

    await tx.shelterMember.updateMany({ where: { userId }, data: { userId: null } });
    // What they asked or answered for a shelter stays, without saying it was them.
    await tx.shelterChange.updateMany({
      where: { requestedByUserId: userId },
      data: { requestedByUserId: null },
    });
    await tx.shelterClaim.updateMany({
      where: { resolvedByUserId: userId },
      data: { resolvedByUserId: null },
    });
    // Those of a shelter they had already left.
    await tx.shelterMember.deleteMany({ where: { invitedByUserId: userId, status: 'INVITED' } });
    await tx.shelterMember.updateMany({
      where: { invitedByUserId: userId },
      data: { invitedByUserId: null },
    });
    if (email) {
      await tx.shelterMember.deleteMany({ where: { invitedEmail: email, status: 'INVITED' } });
      await tx.shelterMember.updateMany({
        where: { invitedEmail: email },
        data: { invitedEmail: null },
      });
    }
  }
}

@ErasureStepProvider()
@Injectable()
export class VerificationRequestsErasureStep implements ErasureStep {
  readonly order = 80;

  async erase(tx: Tx, userId: string): Promise<void> {
    // An approved one is the verification of a shelter that goes on.
    await tx.verificationRequest.deleteMany({
      where: { requesterUserId: userId, shelterId: null },
    });
  }
}
