import { Inject, Injectable, Optional } from '@nestjs/common';
import type { OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { NOTIFICATIONS, NOTIFICATION_TIMING } from '@huellas/shared';
import { PinoLogger } from 'nestjs-pino';
import { CONTACT_CRYPTO } from '../common/ports/contact-crypto.port.js';
import type { ContactCrypto } from '../common/ports/contact-crypto.port.js';
import type { Tx } from '../common/ports/tx.js';
import { madridDay } from '../common/days.js';
import { SPEND } from '../common/ports/spend.port.js';
import type { Spend } from '../common/ports/spend.port.js';
import { ENV } from '../config/env.js';
import type { Env } from '../config/env.js';
import { PrismaService } from '../database/prisma.service.js';
import { Prisma } from '../generated/prisma/client.js';
import type { Notification, NotificationKey } from '../generated/prisma/client.js';
import { MAILER, MailError } from '../mail/mailer.js';
import type { Mailer } from '../mail/mailer.js';
import { renderEmail } from '../mail/template.js';
import { isRationed, rationOf } from './address-ration.js';
import { Composer } from './composer.js';
import { SIGHTING_STATE_KEYS } from './current-state.js';
import type { Composed } from './composer.js';
import { standingAlert } from './grouped-alert.js';
import { quietDelay } from './quiet-delay.js';
import { PUSH_SENDER } from '../common/ports/push-sender.port.js';
import type { PushSender } from '../common/ports/push-sender.port.js';
import { Recipients } from './recipients.js';
import { openParams, withoutSealed } from './sealed-params.js';
import { EMAIL_TEXTS } from './texts.es.js';

export const DISPATCH_INTERVAL_MS = 10_000;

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
export class NotificationDispatcher implements OnApplicationBootstrap, OnModuleDestroy {
  private timer: NodeJS.Timeout | undefined;
  private running: Promise<unknown> | undefined;
  private stopping = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly composer: Composer,
    private readonly recipients: Recipients,
    private readonly logger: PinoLogger,
    @Inject(MAILER) private readonly mailer: Mailer,
    @Inject(CONTACT_CRYPTO) private readonly crypto: ContactCrypto,
    @Inject(ENV) private readonly env: Env,
    @Optional() @Inject(PUSH_SENDER) private readonly push?: PushSender,
    @Optional() @Inject(SPEND) private readonly spend?: Spend,
  ) {}

  onApplicationBootstrap(): void {
    // Tests say when to dispatch.
    if (this.env.NODE_ENV === 'test') return;
    this.timer = setInterval(() => void this.tick(), DISPATCH_INTERVAL_MS);
    this.timer.unref();
  }

  /** Finishes the message being sent; the rest wait for the next start. */
  async onModuleDestroy(): Promise<void> {
    this.stopping = true;
    clearInterval(this.timer);
    await this.running;
  }

  /** One round of the timer. A round still running is not started twice. */
  async tick(): Promise<void> {
    if (this.running) return;
    this.running = this.dispatchDue().catch((error: unknown) => {
      this.logger.error({ err: error }, 'Notifications could not be dispatched');
    });
    try {
      await this.running;
    } finally {
      this.running = undefined;
    }
  }

  /** Sends everything that is due at `now`. Returns how many messages it handled. */
  async dispatchDue(now = new Date()): Promise<number> {
    while (await this.fallBack(now));
    let claimed = 0;
    let handled = 0;
    const work = async () => {
      while (claimed < MAX_PER_RUN && !this.stopping) {
        claimed += 1;
        if (!(await this.dispatchNext(now))) return;
        handled += 1;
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
    if (row.channel === 'EMAIL') {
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
      send = () => this.sendPush(row, userId, composed);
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

  private async sendEmail(row: Notification, to: string[], composed: Composed): Promise<boolean> {
    const { title, body, values, link, images, replyTo } = composed;
    const content = renderEmail({
      title,
      body,
      values,
      images: images?.map((url) => ({ url, label: EMAIL_TEXTS.photo })),
      link: link ? { url: link, label: EMAIL_TEXTS.openLink } : undefined,
      footer: EMAIL_TEXTS.footer,
    });
    await this.mailer.send({ id: row.id, to, replyTo, ...content });
    return true;
  }

  private async sendPush(
    row: Notification,
    userId: string | null,
    composed: Composed,
  ): Promise<boolean> {
    if (!userId) return false;
    const { title, body, values, link } = composed;
    // Tapping the push opens the link, so the text does not spell it out.
    const rendered = renderEmail({
      title,
      body: body.replace(/:? *\{link\}/, '.'),
      values,
      footer: '',
    });
    return this.push!.send(userId, {
      notificationId: row.id,
      title: rendered.subject,
      body: rendered.text,
      url: link,
    });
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
    const { channels, critical } = NOTIFICATIONS[row.key];
    // Before the secrets are wiped: the email that takes over needs them.
    if (row.channel === 'PUSH' && (critical || channels === 'BY_AVAILABILITY')) {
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
