// A week without an answer to "is the animal still with you?" puts the sighting away.
import { Inject, Injectable } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import { eachDue } from '../clocks/each-due.js';
import { ClockProvider } from '../common/ports/clock.port.js';
import type { Clock } from '../common/ports/clock.port.js';
import { NOTIFICATION_PORT } from '../common/ports/notification.port.js';
import type { NotificationPort } from '../common/ports/notification.port.js';
import { PrismaService } from '../database/prisma.service.js';
import { dueSilences, expire, isKept, lockSighting } from './sighting-deadlines.js';

@ClockProvider()
@Injectable()
export class CustodySilenceClock implements Clock {
  constructor(
    private readonly prisma: PrismaService,
    private readonly logger: PinoLogger,
    @Inject(NOTIFICATION_PORT) private readonly notifications: NotificationPort,
  ) {}

  async run(now: Date): Promise<void> {
    const due = await dueSilences(this.prisma, now);
    await eachDue(this.prisma, this.logger, due, async (tx, id) => {
      await lockSighting(tx, id);
      if ((await dueSilences(tx, now, id)).length === 0) return;
      // Linked to a report while the answer was awaited: the question starts over
      // once that link no longer holds it.
      if (await isKept(tx, id, now)) {
        await tx.sighting.update({ where: { id }, data: { custodyCheckSentAt: null } });
        return;
      }
      await expire(tx, this.notifications, id, now);
    });
  }
}
