// The urgent message of an hour is about the report, not about the sighting that
// happened to open the hour: whoever opened it must not be able to take it away
// by changing theirs.
import { criticalDedupeKey, THRESHOLDS } from '@huellas/shared';
import type { Tx } from '../common/ports/tx.js';
import type { Match, Notification } from '../generated/prisma/client.js';

type Key = 'STRONG_MATCH' | 'SIGHTING_LINKED';

/** Which urgent message a pair is worth now, if any. */
function worth({ status, score, pointsInPlay, endorsedBySighterAt }: Match): Key | null {
  if (status !== 'PENDING') return null;
  if (endorsedBySighterAt) return 'SIGHTING_LINKED';
  const strong =
    (score ?? 0) >= THRESHOLDS.critical && (pointsInPlay ?? 0) >= THRESHOLDS.criticalPoints;
  return strong ? 'STRONG_MATCH' : null;
}

/**
 * The message as it should leave: about the sighting that opened it if that one
 * still stands, and otherwise about any other of those it stood for. `null` when
 * none is left.
 */
export async function standingAlert(
  tx: Tx,
  row: Notification,
  { lostReportId, since }: { lostReportId: string; since: string },
): Promise<Notification | null> {
  const report = await tx.lostReport.findUnique({ where: { id: lostReportId } });
  if (report?.status !== 'OPEN' || report.ownerUserId !== row.recipientUserId) return null;

  const from = new Date(Number(since));
  const matches = await tx.match.findMany({
    where: {
      lostReportId,
      status: 'PENDING',
      sighting: { status: 'ACTIVE' },
      OR: [{ updatedAt: { gte: from } }, { sightingId: row.entityId! }],
    },
    orderBy: [
      { endorsedBySighterAt: { sort: 'desc', nulls: 'last' } },
      { score: { sort: 'desc', nulls: 'last' } },
      { id: 'asc' },
    ],
  });
  // Those that had a message of their own have been told.
  const told = await tx.notification.findMany({
    where: {
      dedupeKey: {
        in: matches.map((m) => criticalDedupeKey(row.recipientUserId!, lostReportId, m.sightingId)),
      },
      status: { not: 'CANCELLED' },
    },
    select: { dedupeKey: true },
  });
  const heard = new Set(told.map((message) => message.dedupeKey));
  const standing = matches.filter(
    (match) =>
      worth(match) &&
      !heard.has(criticalDedupeKey(row.recipientUserId!, lostReportId, match.sightingId)),
  );
  const chosen = standing.find((match) => match.sightingId === row.entityId) ?? standing[0];
  if (!chosen) return null;

  return tx.notification.update({
    where: { id: row.id },
    data: { key: worth(chosen)!, entityId: chosen.sightingId },
  });
}
