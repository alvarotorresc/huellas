import type { PushAck } from '@levy/shared';
import { Injectable } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { NotificationTracking } from '../notifications/tracking.js';
import { isAckToken, isMessageAckToken, sessionOf } from './ack-token.js';
import { credentialOf } from './subscribed.js';

/** A device says that a push arrived. A wrong or spent proof changes nothing. */
@Injectable()
export class Acknowledgements {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tracking: NotificationTracking,
  ) {}

  async receive({ notificationId, token }: PushAck): Promise<void> {
    if (isMessageAckToken(token, notificationId)) {
      await this.tracking.recordDelivery(notificationId);
      return;
    }
    const sessionId = sessionOf(token);
    if (!sessionId) return;
    const session = await this.prisma.deviceSession.findFirst({
      where: { id: sessionId, status: 'ACTIVE', revokedAt: null, expiresAt: { gt: new Date() } },
    });
    const credential = session && credentialOf(session);
    if (!credential || !isAckToken(token, notificationId, sessionId, credential.identity)) return;

    const message = await this.prisma.notification.findFirst({
      where: {
        id: notificationId,
        channel: 'PUSH',
        OR: [
          { recipientUserId: session.userId },
          { recipientSighting: { authorUserId: session.userId } },
        ],
      },
      select: { id: true },
    });
    if (message) await this.tracking.recordDelivery(message.id);
  }
}
