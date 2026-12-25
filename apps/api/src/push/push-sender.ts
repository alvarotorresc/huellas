// Sends a message to every device of a person, and forgets the devices that the
// push services say will never receive again.
import { Inject, Injectable } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import type { PushMessage, PushSender } from '../common/ports/push-sender.port.js';
import { PrismaService } from '../database/prisma.service.js';
import { Prisma } from '../generated/prisma/client.js';
import type { DeviceSession } from '../generated/prisma/client.js';
import { ackToken } from './ack-token.js';
import { FcmClient } from './fcm.js';
import { filing } from './filing.js';
import type { Kind } from './filing.js';
import type { Delivery, Outgoing } from './outgoing.js';
import { PushError } from './http.js';
import { PUSH_CONFIG } from './push.config.js';
import type { PushConfig } from './push.config.js';
import { credentialOf, subscribedSessions } from './subscribed.js';
import { sendWebPush } from './web-push.js';

@Injectable()
export class DevicePushSender implements PushSender {
  /** The dispatcher sends the email when this one cannot, or when nobody confirms. */
  readonly backsUp = false;
  private readonly fcm: FcmClient | undefined;

  constructor(
    private readonly prisma: PrismaService,
    private readonly logger: PinoLogger,
    @Inject(PUSH_CONFIG) private readonly config: PushConfig,
  ) {
    this.fcm = config.fcm && new FcmClient(config.fcm);
  }

  /**
   * `true` if any device took the message, `false` if none is left to take it. A
   * failure that may pass is thrown, for the dispatcher to try again.
   */
  async send(userId: string, message: PushMessage): Promise<boolean> {
    const row = await this.prisma.notification.findUniqueOrThrow({
      where: { id: message.notificationId },
      select: { key: true, critical: true, entityId: true },
    });
    const sessions = await this.prisma.deviceSession.findMany({
      where: subscribedSessions(userId),
    });

    const { tag, kind, ttlSeconds, collapseKey } = filing(row, message.notificationId);
    const outgoing = { ttlSeconds, urgent: row.critical, ...(collapseKey && { collapseKey }) };
    const labels = { tag, kind };
    const results = await Promise.allSettled(
      sessions.map((session) => this.sendTo(session, message, labels, outgoing)),
    );

    if (results.some((result) => result.status === 'fulfilled' && result.value === 'accepted')) {
      return true;
    }
    const failed = results.find((result) => result.status === 'rejected');
    if (failed) throw failed.reason;
    return false;
  }

  private async sendTo(
    session: DeviceSession,
    { notificationId, title, body, url, actions }: PushMessage,
    labels: { tag: string; kind: Kind },
    options: Omit<Outgoing, 'payload'>,
  ): Promise<Delivery | 'unsupported'> {
    const credential = credentialOf(session);
    if (!credential) return 'unsupported';
    const outgoing: Outgoing = {
      ...options,
      payload: {
        notificationId,
        title,
        body,
        ...(url && { url }),
        // A data message of Firebase carries strings only.
        ...(actions && { actions: JSON.stringify(actions) }),
        ...labels,
        token: ackToken(notificationId, session.id, credential.identity),
      },
    };

    let delivery: Delivery;
    try {
      if (credential.channel === 'WEB_PUSH') {
        if (!this.config.webPush) return 'unsupported';
        delivery = await sendWebPush(credential.subscription, outgoing, this.config.webPush);
      } else {
        if (!this.fcm) return 'unsupported';
        delivery = await this.fcm.send(credential.identity, outgoing);
      }
    } catch (error) {
      const reason = error instanceof PushError ? error.message : 'unexpected failure';
      this.logger.warn({ sessionId: session.id, notificationId, reason }, 'Push not sent');
      throw error;
    }
    if (delivery === 'gone') await this.forget(session);
    return delivery;
  }

  /** Only the subscription that failed: the device may have made a new one. */
  private async forget(session: DeviceSession): Promise<void> {
    await this.prisma.deviceSession.updateMany({
      where: { id: session.id, pushCredential: { equals: session.pushCredential! } },
      data: { pushChannel: 'NONE', pushCredential: Prisma.DbNull },
    });
  }
}
