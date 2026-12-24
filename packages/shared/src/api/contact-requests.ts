// Whoever saw an animal decides who gets their contact. The first contact an account
// asks for in thirty days is shown at once; after that, a question goes by email and
// is answered without an account, from the link it carries (`/e#c.…`).
import { z } from 'zod';
import { CONTACT_REQUEST_STATES, FINDER_COMPLAINT_REASONS } from '../domain/enums.js';
import { instant } from './fields.js';
import { publicLostReportSchema } from './public.js';

/** How an owner reads the wait for that answer, next to their match. */
export const contactRequestSchema = z.strictObject({
  state: z.enum(CONTACT_REQUEST_STATES),
  /** Until when an answer counts. `null` once there is nothing to wait for. */
  expiresAt: instant.nullable(),
});
export type ContactRequest = z.infer<typeof contactRequestSchema>;

/** The token of the link, which travels in the body and never in an address. */
export const contactLinkSchema = z.strictObject({ token: z.string().max(200) });
export type ContactLink = z.infer<typeof contactLinkSchema>;

export const contactAnswerSchema = z.strictObject({
  token: z.string().max(200),
  grant: z.boolean(),
});
export type ContactAnswer = z.infer<typeof contactAnswerSchema>;

/** "It is not their animal": takes the confirmation back and reports the report. */
export const contactUndoSchema = z.strictObject({
  token: z.string().max(200),
  reason: z.enum(FINDER_COMPLAINT_REASONS).optional(),
});
export type ContactUndo = z.infer<typeof contactUndoSchema>;

/** What the link shows, and what can still be done with it. */
export const finderContactSchema = z.strictObject({
  /** The report asking, with its photos. `null` once it is not public any more. */
  report: publicLostReportSchema.nullable(),
  sightingId: z.uuid(),
  /** There is a question waiting for a yes or a no. */
  canAnswer: z.boolean(),
  /** What was answered, `null` if nothing was. */
  answer: z.boolean().nullable(),
  expiresAt: instant.nullable(),
  /** The family says right now that the sighting is their animal. */
  confirmed: z.boolean(),
  /** The report has or had the sighting as its animal, and that can be taken back. */
  canUndo: z.boolean(),
});
export type FinderContact = z.infer<typeof finderContactSchema>;
