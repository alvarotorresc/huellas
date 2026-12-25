import { Inject, Injectable } from '@nestjs/common';
import { NOTIFICATIONS, NOTIFICATION_TIMING, criticalDedupeKey, dedupeKey } from '@levy/shared';
import { CONTACT_CRYPTO } from '../common/ports/contact-crypto.port.js';
import type { ContactCrypto } from '../common/ports/contact-crypto.port.js';
import type { NotificationPort, NotificationRequest } from '../common/ports/notification.port.js';
import type { Tx } from '../common/ports/tx.js';
import type { NotificationChannel, NotificationKey } from '../generated/prisma/client.js';
import { Recipients } from './recipients.js';
import type { Target } from './recipients.js';
import { assertValidRequest } from './requirements.js';
import { QUOTAS } from '../rate-limit/index.js';
import { sealParams } from './sealed-params.js';

/** The goodbye to a deleted account is about nothing that still exists. */
export type QueuedRequest = Omit<NotificationRequest, 'entity'> & {
  entity: NotificationRequest['entity'] | null;
};

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;

function targetOf({ recipient, entity }: QueuedRequest): Target {
  return {
    recipientUserId: recipient && 'userId' in recipient ? recipient.userId : null,
    recipientShelterId: recipient && 'shelterId' in recipient ? recipient.shelterId : null,
    recipientSightingId: recipient && 'sightingId' in recipient ? recipient.sightingId : null,
    entityType: entity?.type ?? null,
    entityId: entity?.id ?? null,
  };
}

function dedupeKeyOf({ key, recipient, entity, occurrence, params }: QueuedRequest): string {
  const to = recipient ? Object.values(recipient as Record<string, string>)[0]! : undefined;
  if (NOTIFICATIONS[key].critical) {
    if (!recipient || !('userId' in recipient)) {
      throw new Error(`Invalid ${key} notification: it goes to the account of the owner`);
    }
    return criticalDedupeKey(recipient.userId, params!.lostReportId!, entity!.id);
  }
  const about = entity?.id ?? to ?? 'account';
  return dedupeKey(key, { recipient: to ?? about, entity: about, occurrence });
}

/**
 * The outbox: a message is a row written in the transaction of the change that
 * causes it, so there is never one without the other.
 */
@Injectable()
export class NotificationOutbox implements NotificationPort {
  constructor(
    private readonly recipients: Recipients,
    @Inject(CONTACT_CRYPTO) private readonly crypto: ContactCrypto,
  ) {}

  async notify(tx: Tx, request: QueuedRequest): Promise<void> {
    assertValidRequest(request);
    const { key, params = {} } = request;
    let dedupe = dedupeKeyOf(request);
    if (NOTIFICATIONS[key].critical && !(await this.claimPair(tx, key, dedupe))) return;
    const nextHour = NOTIFICATIONS[key].critical ? await this.groupedUntil(tx, request) : null;
    // One message for all the sightings of that hour.
    if (nextHour) dedupe = `${dedupe.slice(0, dedupe.lastIndexOf(':'))}:${nextHour.getTime()}`;

    const target = targetOf(request);
    const channels = await this.recipients.channelsFor(tx, key, target, params.email);
    if (channels.length === 0) return;

    // Whoever reported has a moment to link the pair before the match says it.
    const delay = key === 'STRONG_MATCH' ? NOTIFICATION_TIMING.strongMatchDelayMinutes : 0;
    const notBefore = new Date(
      Math.max(
        request.notBefore?.getTime() ?? 0,
        nextHour?.getTime() ?? 0,
        Date.now() + delay * MINUTE_MS,
      ),
    );
    // A grouped one says from when, to be composed around whatever stands then.
    const since = nextHour && String(nextHour.getTime() - HOUR_MS);
    const written = since ? { ...params, since } : params;
    const stored = JSON.stringify(sealParams(this.crypto, dedupe, written));
    for (const channel of channels) {
      await this.insert(tx, { key, channel, target, dedupe, params: stored, notBefore });
    }
  }

  async cancel(tx: Tx, dedupe: string): Promise<void> {
    // Waits for a send in progress, and then leaves the row as sent.
    await tx.$executeRaw`
      UPDATE notifications
      SET status = 'CANCELLED', params = params - 'sealed' - 'sealedVersion', fallback_due_at = NULL
      WHERE dedupe_key = ${dedupe} AND status = 'PENDING'`;
  }

  /**
   * The two critical messages about a pair of report and sighting share a key: the
   * owner gets only one of them. A link made by a person replaces the announcement
   * of the match that is still waiting.
   */
  private async claimPair(tx: Tx, key: NotificationKey, dedupe: string): Promise<boolean> {
    const rows = await tx.$queryRaw<{ key: string; status: string }[]>`
      SELECT key::text AS key, status::text AS status FROM notifications
      WHERE dedupe_key = ${dedupe} FOR UPDATE`;
    const replaces = (row: { key: string; status: string }) =>
      key === 'SIGHTING_LINKED' && row.key === 'STRONG_MATCH' && row.status === 'PENDING';

    if (rows.some((row) => row.status !== 'CANCELLED' && !replaces(row))) return false;
    if (rows.some(replaces)) await this.cancel(tx, dedupe);
    return true;
  }

  /** When the message has to wait to leave with others, or `null` to leave now. */
  private async groupedUntil(tx: Tx, request: QueuedRequest): Promise<Date | null> {
    const pair = dedupeKeyOf(request);
    const ofReport = pair.slice(0, pair.lastIndexOf(':') + 1);
    // Several people can report at the same instant: each one counts those before it.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`urgent:${ofReport}`}, 0))`;
    const [{ sent }] = await tx.$queryRaw<[{ sent: number }]>`
      SELECT count(DISTINCT dedupe_key)::int AS sent FROM notifications
      WHERE recipient_user_id = ${(request.recipient as { userId: string }).userId}::uuid
        AND critical AND status <> 'CANCELLED'
        AND starts_with(dedupe_key, ${ofReport})
        AND created_at > ${new Date(Date.now() - 24 * HOUR_MS).toISOString()}::timestamptz`;
    if (sent < QUOTAS.urgentAtOncePerReport) return null;
    return new Date((Math.floor(Date.now() / HOUR_MS) + 1) * HOUR_MS);
  }

  private async insert(
    tx: Tx,
    row: {
      key: NotificationKey;
      channel: NotificationChannel;
      target: Target;
      dedupe: string;
      params: string;
      notBefore: Date;
    },
  ): Promise<void> {
    const { key, channel, target, dedupe, params, notBefore } = row;
    const { critical } = NOTIFICATIONS[key];
    // Without an acknowledgement in time, a critical push is followed by an email.
    const fallbackDueAt =
      critical && channel === 'PUSH'
        ? new Date(notBefore.getTime() + NOTIFICATION_TIMING.criticalEmailAfterMinutes * MINUTE_MS)
        : null;

    // One row per message and channel. Only a cancelled one, or the announcement
    // that a link replaces, can be written again.
    await tx.$executeRaw`
      INSERT INTO notifications AS existing (
        id, key, critical, channel, recipient_user_id, recipient_shelter_id,
        recipient_sighting_id, entity_type, entity_id, params, dedupe_key, not_before,
        fallback_due_at, created_at)
      VALUES (
        uuidv7(), ${key}::"NotificationKey", ${critical}, ${channel}::"NotificationChannel",
        ${target.recipientUserId}::uuid, ${target.recipientShelterId}::uuid,
        ${target.recipientSightingId}::uuid, ${target.entityType}::"EntityType",
        ${target.entityId}::uuid, ${params}::jsonb, ${dedupe},
        ${notBefore.toISOString()}::timestamptz,
        ${fallbackDueAt?.toISOString() ?? null}::timestamptz,
        ${new Date().toISOString()}::timestamptz)
      ON CONFLICT (dedupe_key, channel) DO UPDATE SET
        key = EXCLUDED.key, critical = EXCLUDED.critical, status = 'PENDING',
        entity_type = EXCLUDED.entity_type, entity_id = EXCLUDED.entity_id,
        params = EXCLUDED.params, not_before = EXCLUDED.not_before,
        fallback_due_at = EXCLUDED.fallback_due_at, fallback_sent_at = NULL, failed_at = NULL,
        created_at = EXCLUDED.created_at
      WHERE existing.status = 'CANCELLED'
         OR (existing.status = 'PENDING' AND existing.key = 'STRONG_MATCH'
             AND EXCLUDED.key = 'SIGHTING_LINKED')`;
  }
}
