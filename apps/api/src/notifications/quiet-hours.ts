// Quiet hours are read on the clock of the person's device: eleven at night is
// eleven at night wherever they are. Deadlines are another matter, and count in the
// time zone of the country.
import type { Tx } from '../common/ports/tx.js';

/** Minutes after midnight. A window whose start is later than its end spans midnight. */
export interface QuietWindow {
  start: number;
  end: number;
}

const DEFAULT_ZONE = 'Europe/Madrid';
const DAY_MINUTES = 24 * 60;
const MINUTE_MS = 60_000;

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatter(timeZone: string): Intl.DateTimeFormat {
  let found = formatters.get(timeZone);
  if (!found) {
    found = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
    formatters.set(timeZone, found);
  }
  return found;
}

/** The date and the minute of the day that a clock shows there. */
export function wallClock(at: Date, timeZone: string): { day: string; minute: number } {
  const parts = Object.fromEntries(
    formatter(timeZone)
      .formatToParts(at)
      .map(({ type, value }) => [type, value]),
  );
  return {
    day: `${parts.year}-${parts.month}-${parts.day}`,
    minute: Number(parts.hour) * 60 + Number(parts.minute),
  };
}

/** A device can send a name that no calendar knows. */
function knownZone(timeZone: string): string {
  try {
    formatter(timeZone);
    return timeZone;
  } catch {
    return DEFAULT_ZONE;
  }
}

export function isQuiet({ start, end }: QuietWindow, minute: number): boolean {
  return start < end ? minute >= start && minute < end : minute >= start || minute < end;
}

/** How far a clock there is ahead of UTC, in minutes. */
function offset(at: number, timeZone: string): number {
  const { day, minute } = wallClock(new Date(at), timeZone);
  return (Date.parse(`${day}T00:00:00Z`) + minute * MINUTE_MS - at) / MINUTE_MS;
}

/** The next moment after `after` when a clock there shows `minute`. */
export function nextTime(minute: number, timeZone: string, after: Date): Date {
  const from = Math.floor(after.getTime() / MINUTE_MS) * MINUTE_MS;
  const now = wallClock(new Date(from), timeZone).minute;
  const ahead = (minute - now + DAY_MINUTES) % DAY_MINUTES || DAY_MINUTES;
  const guess = from + ahead * MINUTE_MS;
  // The clocks may change in between: an hour more or less to wait.
  return new Date(guess - (offset(guess, timeZone) - offset(from, timeZone)) * MINUTE_MS);
}

/** When the quiet hours that hold `now` end, or `null` outside them. */
export function quietUntil(window: QuietWindow, timeZone: string, now: Date): Date | null {
  if (!isQuiet(window, wallClock(now, timeZone).minute)) return null;
  let end = nextTime(window.end, timeZone, now).getTime();
  // An end that the change of clocks skips over arrives when the clock jumps.
  while (isQuiet(window, wallClock(new Date(end), timeZone).minute)) end += MINUTE_MS;
  return new Date(end);
}

export function quietWindowOf(user: {
  quietHoursStartMinute: number | null;
  quietHoursEndMinute: number | null;
}): QuietWindow | null {
  const { quietHoursStartMinute: start, quietHoursEndMinute: end } = user;
  return start === null || end === null ? null : { start, end };
}

/** The zone of the device the person used last, one that receives pushes first. */
export async function timeZoneOf(tx: Tx, userId: string): Promise<string> {
  const [session] = await tx.$queryRaw<{ timeZone: string }[]>`
    SELECT time_zone AS "timeZone" FROM device_sessions
    WHERE user_id = ${userId}::uuid AND revoked_at IS NULL
    ORDER BY (status = 'ACTIVE') DESC, (push_channel <> 'NONE') DESC, last_used_at DESC
    LIMIT 1`;
  return knownZone(session?.timeZone ?? DEFAULT_ZONE);
}
