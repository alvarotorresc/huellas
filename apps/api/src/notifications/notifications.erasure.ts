import { Injectable } from '@nestjs/common';
import { ErasureStepProvider } from '../common/ports/erasure-step.port.js';
import type { ErasureStep } from '../common/ports/erasure-step.port.js';
import type { Tx } from '../common/ports/tx.js';
import { NotificationOutbox } from './outbox.js';

/**
 * Says goodbye and forgets every other message. The address travels encrypted with
 * the message, because the account no longer has it when it is sent.
 */
@ErasureStepProvider()
@Injectable()
export class NotificationsErasureStep implements ErasureStep {
  readonly order = 90;

  constructor(private readonly outbox: NotificationOutbox) {}

  async erase(tx: Tx, userId: string): Promise<void> {
    const user = await tx.user.findUnique({ where: { id: userId }, select: { email: true } });
    await tx.notification.deleteMany({ where: { recipientUserId: userId } });
    if (!user?.email) return;
    await this.outbox.notify(tx, {
      key: 'ACCOUNT_DELETED_SUMMARY',
      recipient: null,
      entity: null,
      occurrence: userId,
      params: { email: user.email },
    });
  }
}
