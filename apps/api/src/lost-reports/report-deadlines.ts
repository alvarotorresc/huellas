// How long an open report goes on without news from its owner: two reminders and
// then it is put away, always counted from the last time they said it was still
// being looked for.
import { daysSince } from '../clocks/deadlines.js';
import type { Tx } from '../common/ports/tx.js';
import { Prisma } from '../generated/prisma/client.js';
import { RETENTION } from '../retention/periods.js';

const FIRST_REMINDER_DAYS = 30;
const SECOND_REMINDER_DAYS = 60;
const ARCHIVE_DAYS = 90;

/** How long after being put away a report can be brought back. Its contacts wait that long. */
export const REOPENING_MONTHS = RETENTION.reopeningMonths;

/** The moment the reminders and the archive of a report count from. */
export const anchorOf = (report: { renewedAt: Date | null; publishedAt: Date | null }): Date =>
  report.renewedAt ?? report.publishedAt!;

const ANCHOR = Prisma.sql`COALESCE(renewed_at, published_at)`;

/** Open reports owed a reminder, and which of the two. Never one that is due to be put away. */
export function dueReminders(db: Tx, now: Date, id?: string) {
  const second = daysSince(ANCHOR, SECOND_REMINDER_DAYS, now);
  return db.$queryRaw<{ id: string; reminder: 1 | 2 }[]>`
    SELECT id, CASE WHEN ${second} THEN 2 ELSE 1 END AS reminder
    FROM lost_reports
    WHERE status = 'OPEN' AND owner_user_id IS NOT NULL
      AND ${daysSince(ANCHOR, FIRST_REMINDER_DAYS, now)}
      AND NOT ${daysSince(ANCHOR, ARCHIVE_DAYS, now)}
      AND reminder_count < CASE WHEN ${second} THEN 2 ELSE 1 END
      ${id ? Prisma.sql`AND id = ${id}::uuid` : Prisma.empty}
    ORDER BY id`;
}

export function dueArchives(db: Tx, now: Date, id?: string) {
  return db.$queryRaw<{ id: string }[]>`
    SELECT id FROM lost_reports
    WHERE status = 'OPEN' AND ${daysSince(ANCHOR, ARCHIVE_DAYS, now)}
      ${id ? Prisma.sql`AND id = ${id}::uuid` : Prisma.empty}
    ORDER BY id`;
}

/** The account of the owner, then the report: the order an account deletion takes them in. */
export async function lockReport(tx: Tx, id: string): Promise<void> {
  await tx.$queryRaw`
    SELECT 1 FROM users
    WHERE id = (SELECT owner_user_id FROM lost_reports WHERE id = ${id}::uuid) FOR SHARE`;
  await tx.$queryRaw`SELECT 1 FROM lost_reports WHERE id = ${id}::uuid FOR UPDATE`;
}
