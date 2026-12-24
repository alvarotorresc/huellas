// A sighting as whoever saw the animal publishes and edits it.
import { z } from 'zod';
import { CURRENT_LOCATIONS, LOCATION_SOURCES, SPECIES } from '../domain/enums.js';
import { animalShape, checkDescription } from './animals.js';
import {
  areaLabel,
  instant,
  jsonField,
  latLng,
  locationInput,
  optionalText,
  phoneNumber,
} from './fields.js';
import { matchExplanationSchema } from './matches.js';
import { focalPoint } from './photos.js';
import { openPublicLostReportSchema, publicSightingSchema } from './public.js';

/** Header with the token that lets whoever reported act on their own sighting. */
export const SIGHTING_TOKEN_HEADER = 'x-sighting-token';

/** Never public: it is encrypted and only shown to an owner who accepts. */
export const sightingContactSchema = z
  .strictObject({ phone: phoneNumber.optional(), email: z.email().max(254).optional() })
  .refine((contact) => contact.phone ?? contact.email, {
    params: { errorCode: 'CONTACT_REQUIRED' },
  });
export type SightingContactInput = z.infer<typeof sightingContactSchema>;

const traits = z.strictObject(animalShape).omit({ name: true, species: true }).shape;

const sightingShape = {
  species: z.enum(SPECIES),
  inCustody: z.boolean(),
  location: locationInput,
  areaLabel: areaLabel.optional(),
  occurredAt: instant,
  currentLocation: z.enum(CURRENT_LOCATIONS).nullable().optional(),
  contact: sightingContactSchema.optional(),
  comment: optionalText(500).optional(),
  ...z.strictObject(traits).partial().shape,
  noMarksSeen: z.boolean().optional(),
};

export const createSightingSchema = z
  .strictObject({
    ...sightingShape,
    sensitive: z.boolean().optional(),
    focal: focalPoint.optional(),
    /** Published from the page of this report, so it is born linked to it. */
    fromReportCode: z.string().max(20).optional(),
    captcha: z.string().max(4096).optional(),
  })
  .superRefine((sighting, context) => {
    checkDescription(sighting, context);
    if (sighting.inCustody && !sighting.currentLocation) {
      context.addIssue({ code: 'custom', path: ['currentLocation'], message: 'Required' });
    }
    if (!sighting.inCustody && sighting.currentLocation) {
      context.addIssue({ code: 'custom', path: ['currentLocation'], message: 'Not held' });
    }
    if (sighting.inCustody && !sighting.contact) {
      context.addIssue({
        code: 'custom',
        path: ['contact'],
        message: 'Required',
        params: { errorCode: 'CONTACT_REQUIRED' },
      });
    }
    if (sighting.noMarksSeen && sighting.marks?.length) {
      context.addIssue({ code: 'custom', path: ['noMarksSeen'], message: 'There are marks' });
    }
  });
export type CreateSighting = z.infer<typeof createSightingSchema>;

/** `POST /sightings` is `multipart/form-data`: this JSON in `data`, and `photo`. */
export const createSightingUploadSchema = z.strictObject({
  data: jsonField(createSightingSchema),
});

/** Any part. The rules between fields are checked on the result. */
export const updateSightingSchema = z.strictObject({
  ...z.strictObject(sightingShape).partial().shape,
  sensitive: z.boolean().optional(),
});
export type UpdateSighting = z.infer<typeof updateSightingSchema>;

/** The reports the finder recognises. None means "none of these". */
export const linkSightingSchema = z.strictObject({
  reportCodes: z.array(z.string().max(20)).max(5),
});
export type LinkSighting = z.infer<typeof linkSightingSchema>;

/** A sighting as whoever published it sees it. */
export const authorSightingSchema = publicSightingSchema.extend({
  exactLocation: latLng.nullable(),
  locationSource: z.enum(LOCATION_SOURCES).nullable(),
  currentLocation: z.enum(CURRENT_LOCATIONS).nullable(),
  chipNumber: z.string().nullable(),
  contact: z
    .strictObject({ phone: z.string().optional(), email: z.string().optional() })
    .nullable(),
  /** Fields that can still be changed. */
  editableFields: z.array(z.string()),
  publishedAt: instant,
  expiresOn: z.iso.date().nullable(),
  links: z.array(z.strictObject({ reportCode: z.string(), reportName: z.string().nullable() })),
});
export type AuthorSighting = z.infer<typeof authorSightingSchema>;

export const createdSightingSchema = z.strictObject({
  sighting: authorSightingSchema,
  sightingToken: z.string(),
  candidates: z.array(
    z.strictObject({
      report: openPublicLostReportSchema,
      score: z.number().int().min(0).max(100).nullable(),
      explanation: matchExplanationSchema,
    }),
  ),
  bornLinked: z.boolean(),
  notLinkedReason: z.enum(['SPECIES', 'BEFORE_LOSS', 'TOO_FAR', 'LOW_SCORE']).optional(),
});
export type CreatedSighting = z.infer<typeof createdSightingSchema>;

export const sightingLinkExchangeSchema = z.strictObject({ token: z.string().min(10).max(200) });

export const sightingSessionSchema = z.strictObject({
  sightingId: z.uuid(),
  sightingToken: z.string(),
});

export const magicLinkRequestSchema = z.strictObject({
  email: z.email().max(254),
  captcha: z.string().max(4096).optional(),
});
