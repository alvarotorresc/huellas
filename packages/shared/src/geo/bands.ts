// Distance and elapsed time are only ever shown in ranges: an exact figure would
// let someone work out the exact point of a sighting from a few of them.

export type DistanceBand = 'LT_1' | '1_3' | '3_5' | '5_10' | 'GT_10';

export type TimeBand = 'BEFORE' | 'SAME_DAY' | '1_3_DAYS' | '3_7_DAYS' | '1_4_WEEKS' | 'OVER_MONTH';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Each limit belongs to the range that ends at it. */
export function distanceBand(meters: number): DistanceBand {
  if (meters <= 1_000) return 'LT_1';
  if (meters <= 3_000) return '1_3';
  if (meters <= 5_000) return '3_5';
  if (meters <= 10_000) return '5_10';
  return 'GT_10';
}

export function timeBand(lostAt: Date, seenAt: Date): TimeBand {
  const elapsed = seenAt.getTime() - lostAt.getTime();
  if (elapsed < 0) return 'BEFORE';
  if (elapsed <= DAY_MS) return 'SAME_DAY';
  if (elapsed <= 3 * DAY_MS) return '1_3_DAYS';
  if (elapsed <= 7 * DAY_MS) return '3_7_DAYS';
  if (elapsed <= 30 * DAY_MS) return '1_4_WEEKS';
  return 'OVER_MONTH';
}
