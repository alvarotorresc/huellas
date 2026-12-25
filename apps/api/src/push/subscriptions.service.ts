import { createECDH } from 'node:crypto';
import type { PushSubscriptionInput } from '@levy/shared';
import { Inject, Injectable } from '@nestjs/common';
import { AppError } from '../common/app-error.js';
import type { SessionUser } from '../common/ports/session.port.js';
import { PrismaService } from '../database/prisma.service.js';
import { Prisma } from '../generated/prisma/client.js';
import { PUSH_CONFIG } from './push.config.js';
import type { PushConfig } from './push.config.js';

const invalid = (field: string) =>
  new AppError('VALIDATION_ERROR', 400, [{ field: `credential.${field}`, code: 'invalid' }]);

/** A key that is not a point of the curve would fail on every send. */
function isBrowserKey(key: string): boolean {
  try {
    const server = createECDH('prime256v1');
    server.generateKeys();
    server.computeSecret(Buffer.from(key, 'base64url'));
    return true;
  } catch {
    return false;
  }
}

/** Where to push to: it belongs to one session, and ends with it. */
@Injectable()
export class SubscriptionsService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(PUSH_CONFIG) private readonly config: PushConfig,
  ) {}

  async save({ userId, sessionId }: SessionUser, input: PushSubscriptionInput): Promise<void> {
    let stored: Record<string, string>;
    let identity: [field: string, value: string];
    if (input.channel === 'WEB_PUSH') {
      const { endpoint, keys } = input.credential;
      if (!this.config.isPushService(endpoint)) throw invalid('endpoint');
      if (!isBrowserKey(keys.p256dh)) throw invalid('keys.p256dh');
      stored = { endpoint, ...keys };
      identity = ['endpoint', endpoint];
    } else {
      stored = { token: input.credential.token };
      identity = ['token', input.credential.token];
    }

    await this.prisma.$transaction(async (tx) => {
      // A device is one person's at a time: whoever had it before stops being
      // told anything on it.
      await tx.$executeRaw`
        UPDATE device_sessions SET push_channel = 'NONE', push_credential = NULL
        WHERE id <> ${sessionId}::uuid AND push_credential ->> ${identity[0]} = ${identity[1]}`;
      const { count } = await tx.deviceSession.updateMany({
        where: { id: sessionId, userId, status: 'ACTIVE', revokedAt: null },
        data: {
          pushChannel: input.channel,
          pushCredential: stored,
          pushRegisteredAt: new Date(),
        },
      });
      if (count === 0) throw new AppError('UNAUTHORIZED', 401);
    });
  }

  async remove({ userId, sessionId }: SessionUser): Promise<void> {
    await this.prisma.deviceSession.updateMany({
      where: { id: sessionId, userId },
      data: { pushChannel: 'NONE', pushCredential: Prisma.DbNull },
    });
  }
}
