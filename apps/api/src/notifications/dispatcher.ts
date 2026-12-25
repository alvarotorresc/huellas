import { Inject, Injectable, Optional } from '@nestjs/common';
import { NOTIFICATIONS, NOTIFICATION_TIMING } from '@levy/shared';
import { PinoLogger } from 'nestjs-pino';
import { CONTACT_CRYPTO } from '../common/ports/contact-crypto.port.js';
import type { ContactCrypto } from '../common/ports/contact-crypto.port.js';
import type { Tx } from '../common/ports/tx.js';
import { madridDay } from '../common/days.js';
import { SPEND } from '../common/ports/spend.port.js';
import type { Spend } from '../common/ports/spend.port.js';
import { PrismaService } from '../database/prisma.service.js';
import { Prisma } from '../generated/prisma/client.js';
import type { Notification, NotificationKey } from '../generated/prisma/client.js';
import { MAILER, MailError } from '../mail/mailer.js';
import type { Email, Mailer } from '../mail/mailer.js';
import { isRationed, rationOf } from './address-ration.js';
import { Composer } from './composer.js';
import { SIGHTING_STATE_KEYS } from './current-state.js';
import type { Composed } from './composer.js';
import { standingAlert } from './grouped-alert.js';
import { quietDelay } from './quiet-delay.js';
import { PUSH_SENDER } from '../common/ports/push-sender.port.js';
import type { PushBackup, PushSender } from '../common/ports/push-sender.port.js';
import { Recipients } from './recipients.js';
import { openParams, withoutSealed } from './sealed-params.js';

const MINUTE_MS = 60_000;
/** How often a message that does not fit in the day of its address is tried. */
const RATION_HOLD_MS = 60 * MINUTE_MS;
const MIN_RETRY_MS = 30_000;
const MAX_RETRY_MS = 60 * MINUTE_MS;
/** A message that still fails after this is given up. */
const GIVE_UP_MS = 24 * 60 * MINUTE_MS;
/** A code or a link is worth nothing by then. */
const SHORT_LIVED_MS = 10 * MINUTE_MS;
/** Longer than any send, so that a slow provider cannot undo the row lock. */
const TRANSACTION_TIMEOUT_MS = 30_000;
const MAX_PER_RUN = 1000;
/**
 * Messages sent at the same time. Each holds a connection while it waits for the
 * far end, and requests need the rest.
 */
export const AT_ONCE = 3;

type StoredParams = Record<string, string | number>;

const paramsOf = (row: Notification) => (row.params ?? {}) as StoredParams;

/**
 * Sends what waits in the outbox. Each message is locked while it is sent, and
 * another process skips it, so two processes never send the same one. A process
 * that dies half way leaves it pending; the mail provider drops the repetition.
 */
@Injectable()
export class NotificationDispatcher {
  constructor(
    private readonly prisma: PrismaService,
    private readonly composer: Composer,
    private readonly recipients: Recipients,
    private readonly logger: PinoLogger,
    @Inject(MAILER) private readonly mailer: Mailer,
    @Inject(CONTACT_CRYPTO) private readonly crypto: ContactCrypto,
    @Optional() @Inject(PUSH_SENDER) private readonly push?: PushSender,
    @Optional() @Inject(SPEND) private readonly spend?: Spend,
  ) {}

  /**
   * Sends everything that is due, and returns how many messages it handled. A round can
   * be long, so what falls due meanwhile, such as something urgent, is part of it: `at`
   * stops the clock, for the tests. When told to stop it finishes the ones being sent;
   * the rest wait.
   */
  async dispatchDue(at?: Date, signal?: AbortSignal): Promise<number> {
    const clock = () => at ?? new Date();
    while (!signal?.aborted && (await this.fallBack(clock())));
    let claimed = 0;
    let handled = 0;
    const work = async () => {
      while (claimed < MAX_PER_RUN && !signal?.aborted) {
        claimed += 1;
        if (!(await this.dispatchNext(clock()))) return;
        handled += 1;
        await this.fallBack(clock());
      }
    };
    await Promise.all(Array.from({ length: AT_ONCE }, work));
    return handled;
  }

  private async dispatchNext(now: Date): Promise<boolean> {
    // Without a push sender there are no push rows to create, and any left over wait.
    const channels = this.push ? ['EMAIL', 'PUSH'] : ['EMAIL'];
    let claimed: string | undefined;
    try {
      return await this.prisma.$transaction(
        async (tx) => {
          // Critical messages first, then the codes somebody is waiting for. What
          // says how a sighting stands leaves in the order it happened.
          const [next] = await tx.$queryRaw<{ id: string }[]>`
            SELECT id FROM notifications AS next
            WHERE status = 'PENDING' AND not_before <= ${now.toISOString()}::timestamptz
              AND channel::text IN (${Prisma.join(channels)})
              AND NOT (key::text IN (${Prisma.join([...SIGHTING_STATE_KEYS])}) AND EXISTS (
                SELECT 1 FROM notifications AS earlier
                WHERE earlier.entity_id = next.entity_id AND earlier.status = 'PENDING'
                  AND earlier.key::text IN (${Prisma.join([...SIGHTING_STATE_KEYS])})
                  AND earlier.channel::text IN (${Prisma.join(channels)})
                  AND earlier.not_before <= ${now.toISOString()}::timestamptz
                  AND (earlier.created_at, earlier.id) < (next.created_at, next.id)))
            ORDER BY critical DESC, (key IN ('LOGIN_CODE', 'LOGIN_LINK')) DESC, not_before, id
            LIMIT 1 FOR UPDATE SKIP LOCKED`;
          if (!next) return false;
          claimed = next.id;
          const row = await tx.notification.findUniqueOrThrow({ where: { id: next.id } });
          await this.deliver(tx, row, now);
          return true;
        },
        { timeout: TRANSACTION_TIMEOUT_MS },
      );
    } catch (error) {
      if (!claimed) throw error;
      // Something other than the send failed. It is retried later, so that one
      // broken row cannot hold back the rest.
      this.logger.error({ err: error, notificationId: claimed }, 'Notification failed');
      const row = await this.prisma.notification.findUniqueOrThrow({ where: { id: claimed } });
      if (row.status === 'PENDING') await this.postpone(this.prisma, row, true, now);
      return true;
    }
  }

  private async deliver(tx: Tx, claimed: Notification, now: Date): Promise<void> {
    let row = claimed;
    const quiet = await quietDelay(tx, row, now);
    if (quiet) return this.hold(tx, row, quiet);
    // With the daily ration of email running out, what can wait does.
    const short = row.channel === 'EMAIL' ? await this.spend?.holdMail(row.key, now) : null;
    if (short) return this.hold(tx, row, short);
    if (await this.alreadyToldToday(tx, row, now)) return this.drop(tx, row);
    const params = openParams(this.crypto, row.dedupeKey, paramsOf(row));
    if (row.critical && params.since) {
      const standing = await standingAlert(tx, row, {
        lostReportId: params.lostReportId!,
        since: params.since,
      });
      if (!standing) return this.drop(tx, row);
      row = standing;
    }
    const composed = await this.composer.compose(tx, row, params);
    if (!composed) return this.drop(tx, row);

    let send: () => Promise<boolean>;
    let ration: { toDigest: string; causedBy: string } | undefined;
    // The composer words it for the channel of the row.
    if ('email' in composed) {
      const to = params.email ? [params.email] : await this.recipients.emailsFor(tx, row);
      if (to.length === 0) return this.drop(tx, row);
      if (isRationed(row)) {
        const toDigest = this.crypto.digest(to[0]!);
        const { causedBy, full } = await rationOf(tx, row, params, toDigest, now);
        if (full) return this.hold(tx, row, new Date(now.getTime() + RATION_HOLD_MS));
        ration = { toDigest, causedBy };
      }
      send = () => this.sendEmail(row, to, composed);
    } else {
      const userId = await this.recipients.pushUserFor(tx, row);
      const email = userId ? await this.backupOf(tx, row, params) : undefined;
      send = () => this.sendPush(row, userId, composed, email);
    }

    let accepted: boolean;
    try {
      accepted = await send();
    } catch (error) {
      const retryable = !(error instanceof MailError) || error.retryable;
      this.logger.warn(
        {
          notificationId: row.id,
          key: row.key,
          channel: row.channel,
          // A mail error is safe to write down; others go through the scrubber.
          ...(error instanceof MailError ? { reason: error.message } : { err: error }),
        },
        'Notification not sent',
      );
      return this.postpone(tx, row, retryable, now);
    }
    if (!accepted) return this.fail(tx, row, now);

    await tx.notification.update({
      where: { id: row.id },
      data: {
        status: 'SENT',
        sentAt: now,
        failedAt: null,
        ...ration,
        params: withoutSealed(paramsOf(row)),
        fallbackDueAt:
          row.channel === 'PUSH' && row.critical
            ? new Date(now.getTime() + NOTIFICATION_TIMING.criticalEmailAfterMinutes * MINUTE_MS)
            : null,
      },
    });
  }

  private async sendEmail(
    row: Notification,
    to: string[],
    { email, replyTo }: Extract<Composed, { email: unknown }>,
  ): Promise<boolean> {
    await this.mailer.send({
      id: row.id,
      to,
      replyTo,
      ...email,
      type: row.key,
      ...(row.recipientUserId && { userRef: row.recipientUserId }),
      priority: priorityOf(row),
      ...(shortLived(row.key) && { ttlSeconds: SHORT_LIVED_MS / 1000 }),
    });
    return true;
  }

  /**
   * The email behind a push, for a sender that looks after it. The one of something
   * urgent never leaves this outbox: it has to go out also if the sender is down by then.
   */
  private async backupOf(
    tx: Tx,
    row: Notification,
    params: Record<string, string>,
  ): Promise<PushBackup | undefined> {
    if (!this.push?.backsUp || row.critical || !hasBackup(row.key)) return undefined;
    const [to] = await this.recipients.emailsFor(tx, row);
    const written = to && (await this.composer.compose(tx, { ...row, channel: 'EMAIL' }, params));
    if (!written || !('email' in written)) return undefined;
    const { email, replyTo } = written;
    return { to, ...email, ...(replyTo && { replyTo }) };
  }

  private async sendPush(
    row: Notification,
    userId: string | null,
    { push }: Extract<Composed, { push: unknown }>,
    email: PushBackup | undefined,
  ): Promise<boolean> {
    if (!userId) return false;
    return this.push!.send(userId, { notificationId: row.id, ...push, ...(email && { email }) });
  }

  /**
   * Messages grouped by day go once a day, however many things caused them. The
   * lock makes two sent at the same time count each other.
   */
  private async alreadyToldToday(tx: Tx, row: Notification, now: Date): Promise<boolean> {
    if (NOTIFICATIONS[row.key].grouping !== 'PER_DAY' || !row.recipientUserId) return false;
    await tx.$executeRaw`
      SELECT pg_advisory_xact_lock(hashtextextended(${`day:${row.key}:${row.recipientUserId}`}, 0))`;
    const [{ sent }] = await tx.$queryRaw<[{ sent: number }]>`
      SELECT count(*)::int AS sent FROM notifications
      WHERE key = ${row.key}::"NotificationKey" AND recipient_user_id = ${row.recipientUserId}::uuid
        AND id <> ${row.id}::uuid
        AND sent_at >= (${madridDay(now)}::date::timestamp AT TIME ZONE 'Europe/Madrid')`;
    return sent > 0;
  }

  private async hold(tx: Tx, row: Notification, until: Date): Promise<void> {
    await tx.notification.update({ where: { id: row.id }, data: { notBefore: until } });
  }

  /** There is nobody to tell or nothing to say any more. */
  private async drop(tx: Tx, row: Notification): Promise<void> {
    await tx.notification.update({
      where: { id: row.id },
      data: { status: 'CANCELLED', params: withoutSealed(paramsOf(row)) },
    });
  }

  /** Later, waiting longer each time; after a while, never. */
  private async postpone(db: Tx, row: Notification, retryable: boolean, now: Date): Promise<void> {
    const since = row.failedAt ?? now;
    const elapsed = now.getTime() - since.getTime();
    const limit = shortLived(row.key) ? SHORT_LIVED_MS : GIVE_UP_MS;
    if (!retryable || elapsed >= limit) return this.fail(db, row, now);

    const wait = Math.min(Math.max(elapsed, MIN_RETRY_MS), MAX_RETRY_MS);
    await db.notification.update({
      where: { id: row.id },
      // While pending, `failedAt` is when it first failed.
      data: { failedAt: since, notBefore: new Date(now.getTime() + wait) },
    });
  }

  private async fail(db: Tx, row: Notification, now: Date): Promise<void> {
    // Before the secrets are wiped: the email that takes over needs them.
    if (row.channel === 'PUSH' && hasBackup(row.key)) {
      await this.emailInstead(db, row.id, now);
    }
    await db.notification.update({
      where: { id: row.id },
      data: { status: 'FAILED', failedAt: now, params: withoutSealed(paramsOf(row)) },
    });
  }

  /** A critical push that nobody acknowledged in time is also sent by email, once. */
  private async fallBack(now: Date): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      const [due] = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM notifications
        WHERE channel = 'PUSH' AND fallback_due_at <= ${now.toISOString()}::timestamptz
          AND fallback_sent_at IS NULL AND delivered_at IS NULL
          AND status IN ('PENDING', 'SENT', 'FAILED')
        ORDER BY fallback_due_at
        LIMIT 1 FOR UPDATE SKIP LOCKED`;
      if (!due) return false;
      await this.emailInstead(tx, due.id, now);
      // A push that has not left yet must not arrive after the email.
      await tx.notification.updateMany({
        where: { id: due.id, status: 'PENDING' },
        data: { status: 'FAILED', failedAt: now },
      });
      return true;
    });
  }

  private async emailInstead(db: Tx, pushId: string, now: Date): Promise<void> {
    await db.$executeRaw`
      INSERT INTO notifications (
        id, key, critical, channel, recipient_user_id, recipient_shelter_id,
        recipient_sighting_id, entity_type, entity_id, params, dedupe_key, not_before,
        created_at)
      SELECT uuidv7(), key, critical, 'EMAIL', recipient_user_id, recipient_shelter_id,
             recipient_sighting_id, entity_type, entity_id, params, dedupe_key,
             ${now.toISOString()}::timestamptz, created_at
      FROM notifications WHERE id = ${pushId}::uuid
      ON CONFLICT (dedupe_key, channel) DO NOTHING`;
    await db.notification.update({ where: { id: pushId }, data: { fallbackSentAt: now } });
  }
}

function shortLived(key: NotificationKey): boolean {
  return key === 'LOGIN_CODE' || key === 'LOGIN_LINK';
}

/** An email takes the place of its push when that does not make it. */
function hasBackup(key: NotificationKey): boolean {
  const { channels, critical } = NOTIFICATIONS[key];
  return critical || channels === 'BY_AVAILABILITY';
}

/** What somebody is waiting for goes before what can wait for the next day. */
function priorityOf({ key, critical }: Notification): NonNullable<Email['priority']> {
  if (critical || shortLived(key)) return 'urgent';
  return NOTIFICATIONS[key].quietHours === 'IGNORES' ? 'transactional' : 'normal';
}
