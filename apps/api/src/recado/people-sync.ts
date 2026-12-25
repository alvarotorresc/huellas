import { Inject, Injectable, Optional } from '@nestjs/common';
import type { ListedDevice, RecadoClient } from 'recado-client';
import { PrismaService } from '../database/prisma.service.js';
import type { DeviceSession } from '../generated/prisma/client.js';
import { credentialOf, subscribedSessions } from '../push/subscribed.js';
import { RECADO } from './recado.config.js';

/** More than the service has to answer. */
const SEND_TIMEOUT_MS = 10_000;

/** Keeps what the service has about a person like what this application has. */
@Injectable()
export class PeopleSync {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() @Inject(RECADO) private readonly recado?: RecadoClient,
  ) {}

  /** The devices of the sessions that are open now, and no others. */
  async sendDevices(userId: string): Promise<void> {
    const { recado } = this;
    if (!recado) return;
    await this.prisma.$transaction(
      async (tx) => {
        // One list at a time: an older one must not arrive after a newer one.
        await tx.$executeRaw`
          SELECT pg_advisory_xact_lock(hashtextextended(${`devices:${userId}`}, 0))`;
        const sessions = await tx.deviceSession.findMany({
          where: subscribedSessions(userId),
          // Over the most a person can have there, the last ones used stay.
          orderBy: { lastUsedAt: 'asc' },
        });
        await recado.replaceDevices(userId, sessions.flatMap(deviceOf));
      },
      { timeout: SEND_TIMEOUT_MS },
    );
  }

  /**
   * An urgent push that no device could take, such as one of an app that was removed,
   * does not wait for a confirmation that cannot come: its email is due now.
   */
  async checkPush({ notificationId, serviceId }: { notificationId: string; serviceId: string }) {
    const delivery = await this.recado?.getNotification(serviceId);
    if (delivery?.status !== 'failed') return;
    await this.prisma.notification.updateMany({
      where: { id: notificationId, status: 'SENT', deliveredAt: null, fallbackSentAt: null },
      data: { fallbackDueAt: new Date() },
    });
  }

  async forget(userId: string): Promise<void> {
    await this.recado?.forgetUser(userId);
  }
}

function deviceOf(session: DeviceSession): ListedDevice[] {
  const credential = credentialOf(session);
  if (!credential) return [];
  // A push service can be wrong about a device that goes on registering.
  const registeredAt = session.pushRegisteredAt?.toISOString();
  const since = registeredAt && { registeredAt };
  if (credential.channel === 'FCM') {
    return [{ provider: 'fcm', platform: 'android', token: credential.identity, ...since }];
  }
  const { endpoint, p256dh, auth } = credential.subscription;
  return [{ provider: 'webpush', subscription: { endpoint, keys: { p256dh, auth } }, ...since }];
}
