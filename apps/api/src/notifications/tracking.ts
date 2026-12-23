import { Injectable } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';

/** Who opens a message: an account, or whoever holds a sighting. */
export interface Reader {
  userId?: string;
  sightingId?: string;
}

/** Records when a message reached a device and when it was opened. */
@Injectable()
export class NotificationTracking {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * A device acknowledged a push, which also stops the email that would follow. An
   * acknowledgement that comes after that wait is over counts for nothing. The
   * caller checks the proof that comes with it.
   */
  async recordDelivery(notificationId: string, at = new Date()): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      // A device can answer before the send is committed: wait for it.
      await tx.$queryRaw`
        SELECT id FROM notifications WHERE id = ${notificationId}::uuid FOR UPDATE`;
      const { count } = await tx.notification.updateMany({
        where: {
          id: notificationId,
          channel: 'PUSH',
          status: 'SENT',
          OR: [{ fallbackDueAt: null }, { fallbackDueAt: { gt: at } }],
        },
        data: { status: 'DELIVERED', deliveredAt: at },
      });
      return count > 0;
    });
  }

  /** `false` when there is no such message for this reader. */
  async recordOpening(notificationId: string, reader: Reader, at = new Date()): Promise<boolean> {
    const moment = at.toISOString();
    const updated = await this.prisma.$executeRaw`
      UPDATE notifications
      SET status = 'OPENED', opened_at = ${moment}::timestamptz,
          delivered_at = COALESCE(delivered_at, ${moment}::timestamptz)
      WHERE id = ${notificationId}::uuid AND status IN ('SENT', 'DELIVERED')
        AND (recipient_user_id = ${reader.userId ?? null}::uuid
             OR recipient_sighting_id = ${reader.sightingId ?? null}::uuid)`;
    return updated > 0;
  }
}
