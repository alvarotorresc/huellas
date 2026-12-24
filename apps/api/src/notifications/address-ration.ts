// Anybody can leave somebody else's address on a sighting and then act on it, so
// what one address gets in a day is rationed. Past the ration, the first thing
// each account or sighting has to say that day still leaves: filling an address
// must not keep anybody else from being heard there. And what corrects something
// already said never waits.
import type { Tx } from '../common/ports/tx.js';
import type { Notification, NotificationKey } from '../generated/prisma/client.js';
import { QUOTAS } from '../rate-limit/index.js';
import { isSightingState, SIGHTING_STATE_KEYS } from './current-state.js';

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

/**
 * Whose doing a message is: an account, a shelter or else what it is about. It is
 * what a stranger must not be able to use up for somebody else.
 */
async function causeOf(tx: Tx, row: Notification, params: Record<string, string>): Promise<string> {
  // Anybody who knows the address can ask for links, which must not hold back the
  // question about the same sighting.
  if (row.key === 'SIGHTING_MAGIC_LINK') return linkCause(row.entityId);
  if (params.lostReportId) {
    const report = await tx.lostReport.findUnique({
      where: { id: params.lostReportId },
      select: { ownerUserId: true },
    });
    // What the owner is told about their own report is somebody else's doing.
    const owner = report?.ownerUserId;
    if (owner && owner !== row.recipientUserId) return `account:${owner}`;
  }
  // The answer to a handover is for whoever asked for it, one for each.
  if (row.entityType === 'TRANSFER' && row.key !== 'TRANSFER_RESOLVED') {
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

/** It takes back the last thing this address was told about that sighting. */
async function corrects(tx: Tx, row: Notification, toDigest: string): Promise<boolean> {
  if (!isSightingState(row.key)) return false;
  const last = await tx.notification.findFirst({
    where: {
      key: { in: [...SIGHTING_STATE_KEYS] },
      entityId: row.entityId,
      toDigest,
      status: 'SENT',
    },
    orderBy: [{ sentAt: 'desc' }, { createdAt: 'desc' }],
    select: { key: true },
  });
  return last !== null && last.key !== row.key;
}

/**
 * Each confirmation may bring its corrections with it, so one account confirms
 * only so many different sightings to one address before the rest wait.
 */
async function confirmsTooMuch(
  tx: Tx,
  row: Notification,
  { toDigest, causedBy, since }: { toDigest: string; causedBy: string; since: Date },
): Promise<boolean> {
  if (row.key !== 'SIGHTING_CONFIRMED') return false;
  const others = await tx.notification.findMany({
    where: {
      key: 'SIGHTING_CONFIRMED',
      toDigest,
      causedBy,
      sentAt: { gt: since },
      entityId: { not: row.entityId },
    },
    distinct: ['entityId'],
    select: { entityId: true },
  });
  return others.length >= QUOTAS.confirmedSightingsPerAccountAndAddress;
}

/** What an address got in the last day, and how much of it from one cause. */
async function gotToday(tx: Tx, toDigest: string, causedBy: string, since: Date) {
  const [counts] = await tx.$queryRaw<[{ sent: number; theirs: number }]>`
    SELECT count(*)::int AS sent,
           count(*) FILTER (WHERE caused_by = ${causedBy})::int AS theirs
    FROM notifications
    WHERE to_digest = ${toDigest} AND sent_at > ${since.toISOString()}::timestamptz`;
  return counts;
}

const isFull = ({ sent, theirs }: { sent: number; theirs: number }) =>
  theirs > 0 && sent >= QUOTAS.mailsPerAddressPerDay;

const linkCause = (sightingId: string | null) => `link:${sightingId}`;

const dayBefore = (now: Date) => new Date(now.getTime() - 24 * 60 * 60 * 1000);

/** Whether an email with another link to this sighting would be held back now. */
export async function linkWouldWait(tx: Tx, toDigest: string, sightingId: string) {
  return isFull(await gotToday(tx, toDigest, linkCause(sightingId), dayBefore(new Date())));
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
  if (await corrects(tx, row, toDigest)) return { causedBy, full: false };
  const since = dayBefore(now);
  const full =
    isFull(await gotToday(tx, toDigest, causedBy, since)) ||
    (await confirmsTooMuch(tx, row, { toDigest, causedBy, since }));
  return { causedBy, full };
}
