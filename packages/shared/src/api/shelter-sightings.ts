// The animals a shelter takes in, published by its members, and what it is told
// about them. A shelter is reached at its public contact, so none is asked for.
import { z } from 'zod';
import { ANIMAL_STATUSES, SPECIES } from '../domain/enums.js';
import { animalShape, checkDescription } from './animals.js';
import { areaLabel, instant, jsonField, locationInput, optionalText } from './fields.js';
import { matchExplanationSchema } from './matches.js';
import { focalPoint } from './photos.js';
import { openPublicLostReportSchema, publicSightingSchema } from './public.js';

const traits = z.strictObject(animalShape).omit({ name: true, species: true }).shape;

export const shelterSightingDataSchema = z
  .strictObject({
    species: z.enum(SPECIES),
    /** Where the animal was found. */
    location: locationInput,
    areaLabel: areaLabel.optional(),
    occurredAt: instant,
    comment: optionalText(500).optional(),
    ...z.strictObject(traits).partial().shape,
    noMarksSeen: z.boolean().optional(),
    sensitive: z.boolean().optional(),
    focal: focalPoint.optional(),
  })
  .superRefine((sighting, context) => {
    checkDescription(sighting, context);
    if (sighting.noMarksSeen && sighting.marks?.length) {
      context.addIssue({ code: 'custom', path: ['noMarksSeen'], message: 'There are marks' });
    }
  });
export type ShelterSightingData = z.infer<typeof shelterSightingDataSchema>;

/** `multipart/form-data`: this JSON in `data`, and `photo`. */
export const shelterSightingUploadSchema = z.strictObject({
  data: jsonField(shelterSightingDataSchema),
});

export const shelterSightingsQuerySchema = z.strictObject({
  withMatches: z.stringbool().default(false),
});

/**
 * A report that resembles an animal of the shelter. What its owner decided stays
 * theirs, except saying that this animal is theirs.
 */
export const shelterMatchSchema = z.strictObject({
  report: openPublicLostReportSchema,
  score: z.number().int().min(0).max(100).nullable(),
  explanation: matchExplanationSchema.nullable(),
  confirmed: z.boolean(),
});
export type ShelterMatch = z.infer<typeof shelterMatchSchema>;

export const shelterSightingSchema = publicSightingSchema.extend({
  publishedAt: instant,
  /** The profile the shelter made for it, if any. */
  animal: z.strictObject({ id: z.uuid(), status: z.enum(ANIMAL_STATUSES) }).nullable(),
  matches: z.array(shelterMatchSchema).optional(),
});
export type ShelterSighting = z.infer<typeof shelterSightingSchema>;
