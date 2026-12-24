// How long a sighting lives without news. One that somebody only saw is put away
// after fifteen days. Whoever has the animal is asked after sixty whether they still
// do, has seven days to answer and is asked again sixty days after saying yes, for
// as long as they answer. Neither runs while a person's link to an open report
// holds the sighting, nor ever for what a shelter keeps.
import { criticalDedupeKey, keepsSightingAlive } from '@huellas/shared';
import { daysSince } from '../clocks/deadlines.js';
import type { NotificationPort } from '../common/ports/notification.port.js';
import type { Tx } from '../common/ports/tx.js';
import { Prisma } from '../generated/prisma/client.js';
import { EXPIRY_DAYS } from './sighting-rules.js';

/** How long whoever has the animal has to answer. */
export const ANSWER_DAYS = 7;

const only = (id?: string) => (id ? Prisma.sql`AND s.id = ${id}::uuid` : Prisma.empty);
const ALIVE = Prisma.sql`s.status = 'ACTIVE' AND s.shelter_id IS NULL`;
const ANCHOR = Prisma.sql`s.expiry_anchor_at`;

export function dueSeen(db: Tx, now: Date, id?: string) {
  return db.$queryRaw<{ id: string }[]>`
    SELECT s.id FROM sightings s
    WHERE ${ALIVE} AND NOT s.in_custody AND ${daysSince(ANCHOR, EXPIRY_DAYS.seen, now)} ${only(id)}
    ORDER BY s.id`;
}

export function dueQuestions(db: Tx, now: Date, id?: string) {
  return db.$queryRaw<{ id: string }[]>`
    SELECT s.id FROM sightings s
    WHERE ${ALIVE} AND s.in_custody AND s.custody_check_sent_at IS NULL
      AND ${daysSince(ANCHOR, EXPIRY_DAYS.inCustody, now)} ${only(id)}
    ORDER BY s.id`;
}

/**
 * Asked and not answered. The week counts from when the question really left: one
 * still waiting for quiet hours or for the ration of email has not been asked.
 */
export function dueSilences(db: Tx, now: Date, id?: string) {
  const asked = Prisma.sql`s.custody_check_sent_at`;
  return db.$queryRaw<{ id: string }[]>`
    SELECT s.id FROM sightings s
    WHERE ${ALIVE} AND s.in_custody AND ${daysSince(asked, ANSWER_DAYS, now)}
      AND NOT EXISTS (
        SELECT 1 FROM notifications n
        WHERE n.key = 'CUSTODY_CHECK' AND n.entity_id = s.id
          AND (n.status = 'PENDING' OR NOT ${daysSince(Prisma.sql`n.sent_at`, ANSWER_DAYS, now)}))
      ${only(id)}
    ORDER BY s.id`;
}

/** The account of the author, then the sighting: the order an account deletion takes them in. */
export async function lockSighting(tx: Tx, id: string): Promise<void> {
  await tx.$queryRaw`
    SELECT 1 FROM users
    WHERE id = (SELECT author_user_id FROM sightings WHERE id = ${id}::uuid) FOR SHARE`;
  await tx.$queryRaw`SELECT 1 FROM sightings WHERE id = ${id}::uuid FOR UPDATE`;
}

/**
 * Whether something holds a sighting: a link to an open report that a person made
 * or decided on, an owner waiting to hear whether they may have the contact, or a
 * shelter still to answer a transfer. A suggestion nobody has looked at does not.
 */
export async function isKept(tx: Tx, sightingId: string, now: Date): Promise<boolean> {
  const matches = await tx.match.findMany({
    where: { sightingId, lostReport: { status: 'OPEN' } },
    select: {
      status: true,
      origin: true,
      endorsedBySighterAt: true,
      contactRequest: { select: { status: true, expiresAt: true } },
    },
  });
  const held = matches.some(
    ({ contactRequest, ...match }) =>
      keepsSightingAlive(match) ||
      (contactRequest !== null &&
        (contactRequest.status === 'PENDING' || contactRequest.status === 'REVIEW') &&
        contactRequest.expiresAt > now),
  );
  if (held) return true;
  return (await tx.transfer.count({ where: { sightingId, status: 'REQUESTED' } })) > 0;
}

/** Puts it away: off the lists and the matching, still open from its address. */
export async function expire(
  tx: Tx,
  notifications: NotificationPort,
  sightingId: string,
  now: Date,
): Promise<void> {
  await tx.sighting.update({
    where: { id: sightingId },
    data: { status: 'ARCHIVED', archivedAt: now, matchingPendingAt: null },
  });
  // A suggestion still waiting to be announced has nothing left to say.
  const matches = await tx.match.findMany({
    where: { sightingId },
    select: { lostReportId: true, lostReport: { select: { ownerUserId: true } } },
  });
  for (const { lostReportId, lostReport } of matches) {
    if (!lostReport.ownerUserId) continue;
    await notifications.cancel(
      tx,
      criticalDedupeKey(lostReport.ownerUserId, lostReportId, sightingId),
    );
  }
}
