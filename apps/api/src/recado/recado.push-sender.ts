// Push through the service. The devices stay with the sessions of this application,
// which end with them, so the service is told of all those a person has each time.
import { enqueue } from 'recado';
import type { RecadoClient } from 'recado-client';
import { fromPrisma } from 'recado/prisma';
import type { PushMessage, PushSender } from '../common/ports/push-sender.port.js';
import type { PrismaService } from '../database/prisma.service.js';
import { checkPush } from '../jobs/jobs.js';
import { messageAckToken } from '../push/ack-token.js';
import { filing } from '../push/filing.js';
import { askOnce } from './ask.js';
import type { PeopleSync } from './people-sync.js';

/** How long the push services have to take a message before its email leaves instead. */
const TAKEN_WITHIN_SECONDS = 60 * 60;

/** Time for the service to try the devices, before asking what became of them. */
const CHECK_AFTER_MS = 10_000;

export class RecadoPushSender implements PushSender {
  readonly backsUp = true;

  constructor(
    private readonly prisma: PrismaService,
    private readonly recado: RecadoClient,
    private readonly people: PeopleSync,
  ) {}

  async send(userId: string, message: PushMessage): Promise<boolean> {
    const { notificationId, title, body, url, actions, email } = message;
    const row = await this.prisma.notification.findUniqueOrThrow({
      where: { id: notificationId },
      select: { key: true, critical: true, entityId: true },
    });
    const { tag, kind, collapseKey, ttlSeconds } = filing(row, notificationId);

    await this.people.sendDevices(userId);
    const answer = await askOnce(() =>
      this.recado.notify({
        idempotencyKey: `push:${notificationId}`,
        type: row.key,
        userRef: userId,
        priority: row.critical ? 'urgent' : 'normal',
        push: {
          title,
          body,
          data: {
            notificationId,
            ...(url && { url }),
            ...(actions && { actions: JSON.stringify(actions) }),
            tag,
            kind,
            token: messageAckToken(notificationId),
          },
          ...(collapseKey && { collapseKey }),
          // The app shows them itself, with their buttons.
          dataOnly: true,
        },
        ...(email && {
          email,
          // Enough that a push service has it, for when the phone is on.
          fallback: { afterSeconds: TAKEN_WITHIN_SECONDS, unless: 'accepted' },
        }),
        ttlSeconds,
      }),
    );
    // Nothing to send it to and nothing else to send.
    if (answer?.status === 'skipped' || answer?.status === 'failed') return false;
    if (row.critical && answer) {
      await enqueue(
        fromPrisma(this.prisma),
        checkPush,
        { notificationId, serviceId: answer.id },
        { runAt: new Date(Date.now() + CHECK_AFTER_MS) },
      );
    }
    return true;
  }
}
