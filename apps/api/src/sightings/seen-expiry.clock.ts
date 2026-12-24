// "I saw it" lasts fifteen days. Nobody is asked anything.
import { Inject, Injectable } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import { eachDue } from '../clocks/each-due.js';
import { ClockProvider } from '../common/ports/clock.port.js';
import type { Clock } from '../common/ports/clock.port.js';
import { NOTIFICATION_PORT } from '../common/ports/notification.port.js';
import type { NotificationPort } from '../common/ports/notification.port.js';
import { PrismaService } from '../database/prisma.service.js';
import { dueSeen, expire, isKept, lockSighting } from './sighting-deadlines.js';

@ClockProvider()
@Injectable()
export class SeenExpiryClock implements Clock {
  constructor(
    private readonly prisma: PrismaService,
    private readonly logger: PinoLogger,
    @Inject(NOTIFICATION_PORT) private readonly notifications: NotificationPort,
  ) {}

  async run(now: Date): Promise<void> {
    const due = await dueSeen(this.prisma, now);
    await eachDue(this.prisma, this.logger, due, async (tx, id) => {
      await lockSighting(tx, id);
      if ((await dueSeen(tx, now, id)).length === 0 || (await isKept(tx, id, now))) return;
      await expire(tx, this.notifications, id, now);
    });
  }
}
