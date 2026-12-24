// The reports somebody keeps an eye on. Nobody else learns who saved what.
import { z } from 'zod';
import { openPublicLostReportSchema } from './public.js';
import { instant } from './fields.js';

/** How a saved report that is no longer open ended. */
export const SAVED_OUTCOMES = ['FOUND', 'CLOSED', 'ARCHIVED'] as const;

export const savedReportSchema = z.union([
  z.strictObject({ report: openPublicLostReportSchema, savedAt: instant }),
  z.strictObject({
    /** All that is left to show of one that is no longer open. */
    report: z.strictObject({ code: z.string(), name: z.string().nullable() }),
    outcome: z.enum(SAVED_OUTCOMES),
    savedAt: instant,
  }),
]);
export type SavedReportDto = z.infer<typeof savedReportSchema>;

export const savedReportsQuerySchema = z.strictObject({
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export type SavedReportsQuery = z.output<typeof savedReportsQuerySchema>;
