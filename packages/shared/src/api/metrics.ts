// How the service is doing, in figures that name nobody.
import { z } from 'zod';
import { instant } from './fields.js';

export const metricsQuerySchema = z.strictObject({
  from: instant.optional(),
  to: instant.optional(),
  /** Hours an owner has for a sighting to count as answered in time. */
  answerHours: z.coerce.number().int().min(1).max(720).default(24),
});
export type MetricsQuery = z.infer<typeof metricsQuerySchema>;

const count = z.number().int().min(0);
const share = z.strictObject({
  count,
  total: count,
  /** From 0 to 1, or `null` when there is nothing to measure yet. */
  ratio: z.number().min(0).max(1).nullable(),
});

export const metricsSchema = z.strictObject({
  from: instant,
  to: instant,
  /** Animals found through a sighting by somebody who had them. */
  reunions: count,
  /** Linked or suggested pairs that the owner said were theirs. */
  matchPrecision: share,
  /** Middle value, from publishing a report to the first notification about it. */
  hoursToFirstNotice: z.strictObject({ median: z.number().min(0).nullable(), reports: count }),
  criticalNotifications: z.strictObject({ sent: count, delivered: count, opened: count }),
  anonymousSightings: count,
  signups: share,
  shelters: z.strictObject({ verified: count, active: count }),
  adoptions: count,
  /** Sightings put to an owner that got an answer within the hours asked. */
  answeredSightings: share.extend({ withinHours: count }),
  /** People who helped and could be reached that heard how it ended. */
  outcomeNotified: share,
});
export type Metrics = z.infer<typeof metricsSchema>;
