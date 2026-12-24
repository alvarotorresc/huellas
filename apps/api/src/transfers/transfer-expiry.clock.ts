// A request nobody answered in seven days lapses, and whoever made it can take
// the animal to another shelter.
import { Inject, Injectable } from '@nestjs/common';
import { ClockProvider } from '../common/ports/clock.port.js';
import type { Clock } from '../common/ports/clock.port.js';
import { NOTIFICATION_PORT } from '../common/ports/notification.port.js';
import type { NotificationPort } from '../common/ports/notification.port.js';
import { PrismaService } from '../database/prisma.service.js';
import { holdRecipients, lockSighting, lockTransfer } from './locks.js';
import { tellHowItEnded } from './transfer-notices.js';

export const TRANSFER_EXPIRY_DAYS = 7;

@ClockProvider()
@Injectable()
export class TransferExpiryClock implements Clock {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(NOTIFICATION_PORT) private readonly notifications: NotificationPort,
  ) {}

  async run(now: Date): Promise<void> {
    // Days of the calendar of the only country open today.
    const due = await this.prisma.$queryRaw<{ id: string; sightingId: string }[]>`
      SELECT id, sighting_id AS "sightingId" FROM transfers
      WHERE kind = 'SIGHTING' AND status = 'REQUESTED'
        AND (created_at AT TIME ZONE 'Europe/Madrid'
             + make_interval(days => ${TRANSFER_EXPIRY_DAYS}::int))
            AT TIME ZONE 'Europe/Madrid' <= ${now}::timestamptz
      ORDER BY created_at, id`;

    for (const { id, sightingId } of due) {
      await this.prisma.$transaction(async (tx) => {
        await holdRecipients(tx, sightingId);
        await lockSighting(tx, sightingId);
        await lockTransfer(tx, id);
        const transfer = await tx.transfer.findUnique({ where: { id } });
        // Answered while this clock was waiting.
        if (transfer?.status !== 'REQUESTED') return;
        await tx.transfer.update({
          where: { id },
          data: { status: 'EXPIRED', resolvedAt: now },
        });
        await tellHowItEnded(tx, this.notifications, transfer, 'expired');
      });
    }
  }
}
