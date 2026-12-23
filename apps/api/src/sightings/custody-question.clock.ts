// "Is the animal still with you?", after sixty days. Somebody who cannot be written
// to, having left only a phone number, cannot be asked: their sighting is put away.
import { Inject, Injectable } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import { eachDue } from '../clocks/each-due.js';
import { ClockProvider } from '../common/ports/clock.port.js';
import type { Clock } from '../common/ports/clock.port.js';
import { NOTIFICATION_PORT } from '../common/ports/notification.port.js';
import type { NotificationPort, NotificationRecipient } from '../common/ports/notification.port.js';
import type { Tx } from '../common/ports/tx.js';
import { PrismaService } from '../database/prisma.service.js';
import { dueQuestions, expire, isKept, lockSighting } from './sighting-deadlines.js';

@ClockProvider()
@Injectable()
export class CustodyQuestionClock implements Clock {
  constructor(
    private readonly prisma: PrismaService,
    private readonly logger: PinoLogger,
    @Inject(NOTIFICATION_PORT) private readonly notifications: NotificationPort,
  ) {}

  async run(now: Date): Promise<void> {
    const due = await dueQuestions(this.prisma, now);
    await eachDue(this.prisma, this.logger, due, async (tx, id) => {
      await lockSighting(tx, id);
      if ((await dueQuestions(tx, now, id)).length === 0 || (await isKept(tx, id, now))) return;
      const recipient = await this.reachable(tx, id);
      if (!recipient) return expire(tx, this.notifications, id, now);

      await tx.sighting.update({ where: { id }, data: { custodyCheckSentAt: now } });
      await this.notifications.notify(tx, {
        key: 'CUSTODY_CHECK',
        recipient,
        entity: { type: 'SIGHTING', id },
        // Each asking is its own message.
        occurrence: `${now.getTime()}`,
      });
    });
  }

  /** The address left with the sighting, or else the account that published it. */
  private async reachable(tx: Tx, id: string): Promise<NotificationRecipient | null> {
    const sighting = await tx.sighting.findUniqueOrThrow({
      where: { id },
      select: {
        contact: { select: { emailCiphertext: true } },
        author: { select: { id: true, email: true } },
      },
    });
    if (sighting.contact?.emailCiphertext) return { sightingId: id };
    return sighting.author?.email ? { userId: sighting.author.id } : null;
  }
}
