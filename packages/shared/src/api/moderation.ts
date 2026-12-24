// Reporting something, and what the administrator does with everything that waits
// for a person to look at it: one queue of cases and one way of resolving them.
import { z } from 'zod';
import { FINDER_COMPLAINT_REASONS, REVEAL_VIEWERS, SPECIES } from '../domain/enums.js';
import { instant } from './fields.js';

export const COMPLAINT_DETAILS_MAX = 500;

/**
 * Exactly one thing is reported: a lost report, a sighting, a shelter or an animal
 * offered for adoption. Nothing is taken down until a person has looked.
 */
export const complaintSchema = z
  .strictObject({
    reportCode: z.string().trim().min(1).max(20).optional(),
    sightingId: z.uuid().optional(),
    shelterId: z.uuid().optional(),
    adoptionCode: z.string().trim().min(1).max(20).optional(),
    reason: z.enum(FINDER_COMPLAINT_REASONS),
    /** Read by the administrator only, so it may name a phone number or a link. */
    details: z.string().trim().max(COMPLAINT_DETAILS_MAX).optional(),
    captcha: z.string().max(4096).optional(),
  })
  .refine(
    ({ reportCode, sightingId, shelterId, adoptionCode }) =>
      [reportCode, sightingId, shelterId, adoptionCode].filter(Boolean).length === 1,
    { path: ['target'], message: 'Report exactly one thing' },
  );
export type ComplaintInput = z.infer<typeof complaintSchema>;

export const CASE_KINDS = [
  'REPORT',
  'SIGHTING',
  'SHELTER',
  'LISTING',
  'ACCOUNT',
  'CONTACT_REQUEST',
  'HELD_SIGHTING',
  'HANDOVER',
  'FROZEN_SHELTER',
  'VERIFICATION',
] as const;
export type CaseKind = (typeof CASE_KINDS)[number];

export const CASE_ACTIONS = [
  'REMOVE',
  'DISMISS',
  'APPROVE',
  'REJECT',
  'CLOSE',
  'RETURN',
  'REACTIVATE',
] as const;
export type CaseAction = (typeof CASE_ACTIONS)[number];

/** What can be done with each kind of case. The last two have routes of their own. */
export const ACTIONS_OF_CASE: Record<CaseKind, readonly CaseAction[]> = {
  REPORT: ['REMOVE', 'DISMISS'],
  SIGHTING: ['REMOVE', 'DISMISS'],
  SHELTER: ['REMOVE', 'DISMISS'],
  LISTING: ['REMOVE', 'DISMISS'],
  ACCOUNT: ['DISMISS'],
  CONTACT_REQUEST: ['APPROVE', 'REJECT'],
  HELD_SIGHTING: ['CLOSE', 'RETURN', 'REACTIVATE'],
  HANDOVER: ['DISMISS', 'REACTIVATE'],
  FROZEN_SHELTER: [],
  VERIFICATION: [],
};

/** `CONTACT`: somebody's contact is at stake. `LIVE`: it is public right now. */
export const CASE_URGENCIES = ['CONTACT', 'LIVE', 'OTHER'] as const;
export type CaseUrgency = (typeof CASE_URGENCIES)[number];

export const caseSummarySchema = z.strictObject({
  kind: z.enum(CASE_KINDS),
  id: z.uuid(),
  urgency: z.enum(CASE_URGENCIES),
  /** When the oldest thing still waiting arrived. */
  since: instant,
  /** Reports still waiting. Their number never changes the order of the queue. */
  complaints: z.number().int(),
  reasons: z.array(z.string()),
  claimed: z.boolean(),
  /** How many earlier reports about it were turned down. */
  dismissedBefore: z.number().int(),
  actions: z.array(z.enum(CASE_ACTIONS)),
});
export type CaseSummary = z.infer<typeof caseSummarySchema>;

export const caseListQuerySchema = z.strictObject({
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  kind: z.enum(CASE_KINDS).optional(),
});
export type CaseListQuery = z.infer<typeof caseListQuerySchema>;

/** What the administrator needs to judge. A contact is never part of it. */
export const caseContentSchema = z.strictObject({
  status: z.string().nullable(),
  withheld: z.boolean(),
  name: z.string().nullable(),
  species: z.enum(SPECIES).nullable(),
  /** Free text written by people, by the name of its field. */
  texts: z.record(z.string(), z.string()),
  areaLabel: z.string().nullable(),
  /** Whose it is, when an account is behind it. */
  accountId: z.uuid().nullable(),
  shelterId: z.uuid().nullable(),
  reportId: z.uuid().nullable(),
  sightingId: z.uuid().nullable(),
  reportCode: z.string().nullable(),
  createdAt: instant.nullable(),
  /** A shelter closed it on a yes to a claim, which can still be taken back. */
  reopenable: z.boolean(),
  /** Addresses that only answer to an administrator. */
  photos: z.array(z.string()),
  hasPhone: z.boolean(),
  hasEmail: z.boolean(),
});
export type CaseContent = z.infer<typeof caseContentSchema>;

export const revealEntrySchema = z.strictObject({
  viewer: z.enum(REVEAL_VIEWERS),
  /** `null` once the account that read it was deleted. */
  accountId: z.uuid().nullable(),
  sightingId: z.uuid(),
  reportId: z.uuid().nullable(),
  /** Whoever was read could not be asked first. */
  phoneOnly: z.boolean(),
  reason: z.string().nullable(),
  revealedAt: instant,
});
export type RevealEntry = z.infer<typeof revealEntrySchema>;

export const caseDetailSchema = z.strictObject({
  case: caseSummarySchema,
  content: caseContentSchema,
  /** Names the reports waiting, which turning them down has to quote. */
  version: z.string(),
  complaints: z.array(
    z.strictObject({
      reason: z.string(),
      details: z.string().nullable(),
      status: z.string(),
      /** Whether an account stands behind it. Which one is never said. */
      signedIn: z.boolean(),
      createdAt: instant,
      resolutionNote: z.string().nullable(),
    }),
  ),
  /** Who read contacts around this case, without the contacts. */
  reveals: z.array(revealEntrySchema),
  /** Times whoever saw an animal said it was not the animal of the report. */
  confirmationsUndone: z.number().int(),
});
export type CaseDetail = z.infer<typeof caseDetailSchema>;

const note = z
  .string()
  .trim()
  .max(500)
  .default('')
  .refine((value) => value.length > 0, { params: { errorCode: 'REASON_REQUIRED' } });

export const resolveCaseSchema = z.strictObject({
  action: z.enum(CASE_ACTIONS),
  /** Why, for the record. */
  note,
  /** What whoever published it is told. Defaults to what was reported first. */
  reason: z.enum(FINDER_COMPLAINT_REASONS).optional(),
  /** The `version` of the case that was read: turning down reports needs it. */
  version: z.string().max(100).optional(),
});
export type ResolveCase = z.infer<typeof resolveCaseSchema>;

export const restoreCaseSchema = z.strictObject({ note });
export type RestoreCase = z.infer<typeof restoreCaseSchema>;

export const revealQuerySchema = z
  .strictObject({ userId: z.uuid().optional(), sightingId: z.uuid().optional() })
  .refine(({ userId, sightingId }) => Boolean(userId) !== Boolean(sightingId), {
    path: ['userId'],
    message: 'Ask by account or by sighting',
  });
export type RevealQuery = z.infer<typeof revealQuerySchema>;

export const contactAccessSchema = z.strictObject({ reason: note });
export type ContactAccess = z.infer<typeof contactAccessSchema>;

export const accessedContactSchema = z.strictObject({
  phone: z.string().nullable(),
  email: z.string().nullable(),
});
export type AccessedContact = z.infer<typeof accessedContactSchema>;
