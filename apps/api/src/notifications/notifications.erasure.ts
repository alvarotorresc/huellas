import { Injectable } from '@nestjs/common';
import { enqueue } from 'recado';
import { fromPrisma } from 'recado/prisma';
import { ErasureStepProvider } from '../common/ports/erasure-step.port.js';
import type { ErasureStep } from '../common/ports/erasure-step.port.js';
import type { Tx } from '../common/ports/tx.js';
import { forgetPerson } from '../jobs/jobs.js';
import { NotificationOutbox } from './outbox.js';

const SECOND_TIME_MS = 10 * 60 * 1000;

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
    await enqueue(fromPrisma(tx), forgetPerson, { userId });
    // And again, for a message that was on its way to the service just then.
    const again = new Date(Date.now() + SECOND_TIME_MS);
    await enqueue(fromPrisma(tx), forgetPerson, { userId }, { runAt: again });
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
