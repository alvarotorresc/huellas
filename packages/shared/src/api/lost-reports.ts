// A lost report as its owner prepares, publishes, edits and closes it.
import { z } from 'zod';
import { CLOSE_REASONS, LOCATION_SOURCES, REPORT_STATUSES } from '../domain/enums.js';
import { animalShape, createAnimalSchema } from './animals.js';
import { areaLabel, instant, latLng, locationInput, phoneNumber, publicZone } from './fields.js';
import { photoSchema } from './photos.js';
import { publicTraits } from './public.js';
import { warningKey } from './warnings.js';

/** From a profile the person already has, or from scratch: exactly one of the two. */
export const createLostReportSchema = z
  .strictObject({ animalId: z.uuid().optional(), animal: createAnimalSchema.optional() })
  .refine((body) => (body.animalId === undefined) !== (body.animal === undefined), {
    message: 'Give either animalId or animal',
  });
export type CreateLostReport = z.infer<typeof createLostReportSchema>;

/** Any part of the description, the place and the moment of the loss. */
export const updateLostReportSchema = z.strictObject({
  ...z.strictObject(animalShape).partial().shape,
  location: locationInput.optional(),
  areaLabel: areaLabel.optional(),
  lostAt: instant.optional(),
});
export type UpdateLostReport = z.infer<typeof updateLostReportSchema>;

export const closeLostReportSchema = z
  .strictObject({
    reason: z.enum(CLOSE_REASONS),
    /** The accepted match that brought the animal home. */
    resolvingMatchId: z.uuid().optional(),
  })
  .refine((body) => body.reason === 'FOUND' || body.resolvingMatchId === undefined, {
    path: ['resolvingMatchId'],
    message: 'Only a found animal has a match that resolved it',
  });
export type CloseLostReport = z.infer<typeof closeLostReportSchema>;

/** The number the owner lets others ask for. */
export const ownerPhoneSchema = z.strictObject({ phone: phoneNumber });
export type OwnerPhone = z.infer<typeof ownerPhoneSchema>;

export const ownerPhoneRemovedSchema = z.strictObject({ warningKey });

export const ownerLostReportSchema = z.strictObject({
  id: z.uuid(),
  animalId: z.uuid(),
  /** With the display prefix. Drafts have none. */
  code: z.string().nullable(),
  status: z.enum(REPORT_STATUSES),
  name: z.string().nullable(),
  ...publicTraits,
  chipNumber: z.string().nullable(),
  photos: z.array(photoSchema),
  lostAt: instant.nullable(),
  areaLabel: z.string().nullable(),
  /** What others see. */
  location: publicZone.nullable(),
  /** The point itself, which only the owner sees. */
  exactLocation: latLng.nullable(),
  locationSource: z.enum(LOCATION_SOURCES).nullable(),
  /** The number itself is only answered by `GET …/owner-phone`. */
  hasPhone: z.boolean(),
  publishedAt: instant.nullable(),
  publishedOn: z.iso.date().nullable(),
  closedAt: instant.nullable(),
  closeReason: z.enum(CLOSE_REASONS).nullable(),
  archivedAt: instant.nullable(),
  reminderCount: z.number().int(),
  matchCounts: z.strictObject({
    pending: z.number().int(),
    accepted: z.number().int(),
    unsure: z.number().int(),
  }),
});
export type OwnerLostReport = z.infer<typeof ownerLostReportSchema>;

export const updatedLostReportSchema = ownerLostReportSchema.extend({
  /** The profile of the animal now differs: offer to copy the report into it. */
  offerAnimalUpdate: z.boolean(),
});
export type UpdatedLostReport = z.infer<typeof updatedLostReportSchema>;
