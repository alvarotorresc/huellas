// Matches between a sighting and a lost report, as the owner of the report reads
// and decides them.
import { z } from 'zod';
import {
  CURRENT_LOCATIONS,
  MATCH_ORIGINS,
  MATCH_STATUSES,
  SHELTER_CLAIM_STATES,
} from '../domain/enums.js';
import type { DistanceBand, TimeBand } from '../geo/bands.js';
import { ATTRIBUTES } from '../matching/constants.js';
import { contactRequestSchema } from './contact-requests.js';
import { instant } from './fields.js';
import { publicSightingSchema } from './public.js';
import { warningKey } from './warnings.js';

const DISTANCE_BANDS = ['LT_1', '1_3', '3_5', '5_10', 'GT_10'] as const satisfies DistanceBand[];
const TIME_BANDS = [
  'BEFORE',
  'SAME_DAY',
  '1_3_DAYS',
  '3_7_DAYS',
  '1_4_WEEKS',
  'OVER_MONTH',
] as const satisfies TimeBand[];

/** The same shape as `ScoreResult['explanation']` of the matching rules. */
export const matchExplanationSchema = z.strictObject({
  minimal: z.boolean(),
  matched: z.array(z.enum(ATTRIBUTES)),
  partial: z.array(z.enum(ATTRIBUTES)),
  mismatched: z.array(z.enum(ATTRIBUTES)),
  distanceBand: z.enum(DISTANCE_BANDS),
  timeBand: z.enum(TIME_BANDS),
});

export const ownerMatchSchema = z.strictObject({
  id: z.uuid(),
  origin: z.enum(MATCH_ORIGINS),
  status: z.enum(MATCH_STATUSES),
  score: z.number().int().min(0).max(100).nullable(),
  explanation: matchExplanationSchema.nullable(),
  chip: z.enum(['SAME', 'DIFFERENT']).nullable(),
  /** Rules that the pair does not pass, for a match the owner made by hand. */
  fit: z.strictObject({ outOfTime: z.boolean(), outOfRange: z.boolean() }),
  createdAt: instant,
  sighting: publicSightingSchema,
  blockedByAnotherReport: z.boolean(),
  /** Present while, or after, permission for the contact had to be asked. */
  contactRequest: contactRequestSchema.optional(),
  /**
   * The animal is held by a shelter, which has to agree that it is theirs. Until
   * it does, accepting takes the sighting away from nobody.
   */
  shelterClaim: z.strictObject({ state: z.enum(SHELTER_CLAIM_STATES) }).optional(),
});
export type OwnerMatch = z.infer<typeof ownerMatchSchema>;

/** `PENDING` undoes an earlier decision. */
export const matchDecisionSchema = z.strictObject({
  status: z.enum(['ACCEPTED', 'REJECTED', 'UNSURE', 'PENDING']),
});
export type MatchDecisionInput = z.infer<typeof matchDecisionSchema>;

export const revealedContactSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('PERSON'),
    phone: z.string().optional(),
    email: z.string().optional(),
    currentLocation: z.enum(CURRENT_LOCATIONS).nullable(),
    scamWarningKey: warningKey,
  }),
  z.strictObject({
    kind: z.literal('SHELTER'),
    name: z.string(),
    publicPhone: z.string().optional(),
    publicEmail: z.string(),
    scamWarningKey: warningKey,
  }),
]);
export type RevealedContactDto = z.infer<typeof revealedContactSchema>;

/** Fields a sighting may know that the report does not. */
export const SUGGESTABLE_FIELDS = [
  'breedKey',
  'size',
  'sex',
  'coatLength',
  'collar',
  'collarColor',
  'marks',
  'chipNumber',
] as const;
export type SuggestableField = (typeof SUGGESTABLE_FIELDS)[number];

export const matchDecisionResultSchema = z.strictObject({
  match: ownerMatchSchema,
  contact: revealedContactSchema.optional(),
  similar: z.array(publicSightingSchema).optional(),
  /** Offered, never written: `apply-fields` copies the ones the owner picks. */
  suggestedFields: z.array(z.enum(SUGGESTABLE_FIELDS)).optional(),
  suggestClose: z.boolean().optional(),
});
export type MatchDecisionResult = z.infer<typeof matchDecisionResultSchema>;

export const applyFieldsSchema = z.strictObject({
  fields: z.array(z.string().max(30)).min(1).max(SUGGESTABLE_FIELDS.length),
});

/** The owner links a sighting they found by themselves. */
export const proposeMatchSchema = z.strictObject({
  sightingId: z.uuid(),
  acknowledgeMismatch: z.boolean().optional(),
});
