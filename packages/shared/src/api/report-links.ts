// What the link of an email about one report shows and does, without signing in.
// Opening it changes nothing: only the second request does.
import { z } from 'zod';
import { REPORT_STATUSES, SPECIES } from '../domain/enums.js';

export const reportLinkSchema = z.strictObject({ token: z.string().min(10).max(200) });
export type ReportLink = z.infer<typeof reportLinkSchema>;

export const reportLinkViewSchema = z.strictObject({
  code: z.string(),
  name: z.string().nullable(),
  species: z.enum(SPECIES),
  status: z.enum(REPORT_STATUSES),
  /** What one tap would do now, or `null` when there is nothing left to do. */
  action: z.enum(['RENEW', 'REOPEN']).nullable(),
});
export type ReportLinkView = z.infer<typeof reportLinkViewSchema>;
