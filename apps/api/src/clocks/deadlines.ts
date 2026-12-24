// Deadlines count days of the calendar of the only country open today: "in thirty
// days" is the same time of day thirty days later, also when the clocks change
// in between, and wherever in the country the person is.
import { madridDay } from '../common/days.js';
import { Prisma } from '../generated/prisma/client.js';

/** Whether `days` have gone by since the moment in `anchor`, a `timestamptz`. */
export function daysSince(anchor: Prisma.Sql, days: number, now: Date): Prisma.Sql {
  return Prisma.sql`
    (((${anchor}) AT TIME ZONE 'Europe/Madrid' + make_interval(days => ${days}::int))
      AT TIME ZONE 'Europe/Madrid' <= ${now.toISOString()}::timestamptz)`;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** The day a deadline of `days` falls on, as `2027-01-31`. */
export function dayAfter(anchor: Date, days: number): string {
  return new Date(Date.parse(`${madridDay(anchor)}T00:00:00Z`) + days * DAY_MS)
    .toISOString()
    .slice(0, 10);
}
