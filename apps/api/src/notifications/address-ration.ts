// Anybody can leave somebody else's address on a sighting and then act on it, so
// what one address gets in a day is rationed. Past the ration, the first thing
// each account or sighting has to say that day still leaves: filling an address
// must not keep anybody else from being heard there.
import type { Tx } from '../common/ports/tx.js';
import type { Notification, NotificationKey } from '../generated/prisma/client.js';
import { QUOTAS } from '../rate-limit/index.js';

/**
 * Codes and links to get in have limits of their own, urgent alerts are grouped by
 * report, and a goodbye is asked for by whoever gets it.
 */
const OWN_LIMITS: readonly NotificationKey[] = [
  'LOGIN_CODE',
  'LOGIN_LINK',
  'ACCOUNT_DELETED_SUMMARY',
  'SIGHTING_LINKED',
  'STRONG_MATCH',
];

/** A shelter is an organisation the administrator has checked, not a typed address. */
export const isRationed = (row: Notification): boolean =>
  !OWN_LIMITS.includes(row.key) && row.recipientShelterId === null;

/** Whose doing a message is: an account, a shelter or else what it is about. */
async function causeOf(tx: Tx, row: Notification, params: Record<string, string>): Promise<string> {
  if (params.lostReportId) {
    const report = await tx.lostReport.findUnique({
      where: { id: params.lostReportId },
      select: { ownerUserId: true },
    });
    if (report?.ownerUserId) return `account:${report.ownerUserId}`;
  }
  if (row.entityType === 'TRANSFER') {
    const transfer = await tx.transfer.findUnique({ where: { id: row.entityId! } });
    const shelterId = transfer?.toShelterId ?? transfer?.fromShelterId;
    if (shelterId) return `shelter:${shelterId}`;
  }
  if (row.entityType === 'MEMBERSHIP') {
    const member = await tx.shelterMember.findUnique({ where: { id: row.entityId! } });
    if (member) return `shelter:${member.shelterId}`;
  }
  return `${row.entityType}:${row.entityId}`;
}

/**
 * Whether the message has to wait, and whose it is. Holds the address until the
 * commit, so that two sent at once count each other.
 */
export async function rationOf(
  tx: Tx,
  row: Notification,
  params: Record<string, string>,
  toDigest: string,
  now: Date,
): Promise<{ causedBy: string; full: boolean }> {
  const causedBy = await causeOf(tx, row, params);
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`mail:${toDigest}`}, 0))`;
  const since = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const [{ sent, theirs }] = await tx.$queryRaw<[{ sent: number; theirs: number }]>`
    SELECT count(*)::int AS sent,
           count(*) FILTER (WHERE caused_by = ${causedBy})::int AS theirs
    FROM notifications
    WHERE to_digest = ${toDigest} AND sent_at > ${since.toISOString()}::timestamptz`;
  return { causedBy, full: sent >= QUOTAS.mailsPerAddressPerDay && theirs > 0 };
}
