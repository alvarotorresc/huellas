// What anybody may see without an account. Every response lists its fields one by
// one: a phone number, an email address, an exact point or the identifier of a
// person has no field to travel in.
import { z } from 'zod';
import {
  COAT_LENGTHS,
  COLLAR_COLORS,
  COLLAR_STATUSES,
  COLORS,
  MARKS,
  SEXES,
  SIGHTING_STATUSES,
  SIZES,
  SPECIES,
} from '../domain/enums.js';
import { instant, latLng, publicZone } from './fields.js';
import { photoSchema } from './photos.js';
import { warningKey } from './warnings.js';

/** The closed fields of an animal as they are shown: `null` and `[]` mean unknown. */
export const publicTraits = {
  species: z.enum(SPECIES),
  colors: z.array(z.enum(COLORS)),
  breedKey: z.string().nullable(),
  size: z.enum(SIZES).nullable(),
  sex: z.enum(SEXES).nullable(),
  coatLength: z.enum(COAT_LENGTHS).nullable(),
  collar: z.enum(COLLAR_STATUSES).nullable(),
  collarColor: z.enum(COLLAR_COLORS).nullable(),
  marks: z.array(z.enum(MARKS)),
  marksNote: z.string().nullable(),
};

/** A day without a time, as `2026-12-23`. */
const day = z.iso.date();
/** The last four characters of a chip number, the most that others see. */
const chipLast4 = z.string().length(4).nullable();

export const openPublicLostReportSchema = z.strictObject({
  /** With the display prefix. */
  code: z.string(),
  state: z.literal('OPEN'),
  name: z.string().nullable(),
  ...publicTraits,
  chipLast4,
  photos: z.array(photoSchema),
  /** The published zone, never the place itself. */
  location: publicZone,
  areaLabel: z.string().nullable(),
  lostAt: instant,
  publishedOn: day,
  /** Whether a phone number can be asked for, which `POST …/phone` answers. */
  hasPhone: z.boolean(),
});
export type OpenPublicLostReport = z.infer<typeof openPublicLostReportSchema>;

/** A closed report only says that it closed, so it has no poster to make. */
export const closedPublicLostReportSchema = z.strictObject({
  code: z.string(),
  state: z.enum(['CLOSED_FOUND', 'CLOSED_OTHER']),
  name: z.string().nullable(),
});

export const publicLostReportSchema = z.discriminatedUnion('state', [
  openPublicLostReportSchema,
  closedPublicLostReportSchema,
]);
export type PublicLostReport = z.infer<typeof publicLostReportSchema>;

export const publicSightingSchema = z.strictObject({
  id: z.uuid(),
  status: z.enum(SIGHTING_STATUSES),
  inCustody: z.boolean(),
  ...publicTraits,
  noMarksSeen: z.boolean(),
  comment: z.string().nullable(),
  chipLast4,
  occurredAt: instant,
  publishedOn: day,
  photo: photoSchema.nullable(),
  location: publicZone.nullable(),
  areaLabel: z.string().nullable(),
  /** Only when a shelter holds the animal: otherwise nothing says who saw it. */
  shelter: z.strictObject({ id: z.uuid(), name: z.string() }).nullable(),
  /** Only when the animal was adopted through a shelter. */
  adoptedVia: z
    .strictObject({
      shelterName: z.string(),
      publicPhone: z.string().nullable(),
      publicEmail: z.string(),
    })
    .nullable(),
});
export type PublicSighting = z.infer<typeof publicSightingSchema>;

/** Asking for the number of an owner costs a proof of work, solved in the background. */
export const lostReportPhoneRequestSchema = z
  .strictObject({ captcha: z.string().max(4096).optional() })
  // A request without a body is one without the proof, and is answered as such.
  .default({});
export type LostReportPhoneRequest = z.infer<typeof lostReportPhoneRequestSchema>;

export const lostReportPhoneSchema = z.strictObject({
  phone: z.string(),
  scamWarningKey: warningKey,
});
export type LostReportPhone = z.infer<typeof lostReportPhoneSchema>;

export const publicShelterAnimalSchema = z.strictObject({
  code: z.string(),
  status: z.enum(['ADOPTION_AVAILABLE', 'ADOPTION_RESERVED']),
  name: z.string().nullable(),
  ...publicTraits,
  approxAgeMonths: z.number().int().nullable(),
  neutered: z.boolean().nullable(),
  temperament: z.string().nullable(),
  adoptionRequirements: z.string().nullable(),
  chipLast4,
  photos: z.array(photoSchema),
});
export type PublicShelterAnimal = z.infer<typeof publicShelterAnimalSchema>;

/** What a code leads to. */
export const codeLookupSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('report'), report: publicLostReportSchema }),
  z.strictObject({
    kind: z.literal('adoption'),
    animal: publicShelterAnimalSchema,
    /** Who offers it, with its own public page. */
    shelter: z.strictObject({ id: z.uuid(), name: z.string() }),
  }),
]);
export type CodeLookup = z.infer<typeof codeLookupSchema>;

const coordinate = (limit: number) => z.coerce.number().min(-limit).max(limit);

export const EXPLORE_TYPES = ['lost', 'seen', 'in_custody'] as const;
export type ExploreType = (typeof EXPLORE_TYPES)[number];

export const EXPLORE_RADIUS_KM = { min: 0.5, default: 25, max: 500 } as const;

const filters = {
  species: z.enum(SPECIES).optional(),
  type: z.enum(EXPLORE_TYPES).optional(),
};

export const exploreQuerySchema = z.strictObject({
  lat: coordinate(90),
  lng: coordinate(180),
  radiusKm: z.coerce
    .number()
    .min(EXPLORE_RADIUS_KM.min)
    .max(EXPLORE_RADIUS_KM.max)
    .default(EXPLORE_RADIUS_KM.default),
  ...filters,
  /** Lost since, or seen since, this moment. */
  since: z.union([z.iso.datetime({ offset: true }), z.iso.date()]).optional(),
  cursor: z.string().max(200).optional(),
});
export type ExploreQuery = z.output<typeof exploreQuerySchema>;

const card = {
  species: z.enum(SPECIES),
  colors: publicTraits.colors,
  breedKey: publicTraits.breedKey,
  size: publicTraits.size,
  /** Small picture, or none. `sensitive` asks the client to blur it first. */
  photo: photoSchema.nullable(),
  location: publicZone,
  areaLabel: z.string().nullable(),
  /** When it was lost, or seen. */
  occurredAt: instant,
  publishedOn: day,
  /** From the point searched to the published zone, in ranges. */
  distanceBand: z.enum(['LT_1', '1_3', '3_5', '5_10', 'GT_10']),
};

export const exploreCardSchema = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('LOST'),
    code: z.string(),
    name: z.string().nullable(),
    ...card,
  }),
  z.strictObject({ type: z.enum(['SEEN', 'IN_CUSTODY']), sightingId: z.uuid(), ...card }),
]);
export type ExploreCard = z.infer<typeof exploreCardSchema>;

export const MAP_POINT_LIMIT = 500;
/** Widest and tallest view the map answers, in degrees: all of Spain fits. */
export const MAP_MAX_SPAN = { lng: 30, lat: 20 } as const;

/** `bbox=west,south,east,north`, in degrees. */
const boundingBox = z
  .string()
  .max(100)
  .transform((text, context) => {
    const values = text.split(',').map((value) => (value.trim() ? Number(value) : NaN));
    const [west = NaN, south = NaN, east = NaN, north = NaN] = values;
    const inRange = Math.max(Math.abs(south), Math.abs(north)) <= 90;
    const sides = Math.max(Math.abs(west), Math.abs(east)) <= 180;
    if (values.length !== 4 || !inRange || !sides || !(west < east && south < north)) {
      context.addIssue({ code: 'custom', message: 'Invalid bounding box' });
      return z.NEVER;
    }
    return { west, south, east, north };
  });

export const mapQuerySchema = z.strictObject({ bbox: boundingBox, ...filters });
export type MapQuery = z.output<typeof mapQuerySchema>;

export const mapPointSchema = z.discriminatedUnion('type', [
  latLng.extend({ type: z.literal('LOST'), species: z.enum(SPECIES), code: z.string() }),
  latLng.extend({
    type: z.enum(['SEEN', 'IN_CUSTODY']),
    species: z.enum(SPECIES),
    sightingId: z.uuid(),
  }),
]);
export type MapPoint = z.infer<typeof mapPointSchema>;

export const geocodingQuerySchema = z.strictObject({ q: z.string().trim().min(3).max(200) });

export const geocodingSuggestionSchema = latLng.extend({
  label: z.string(),
  /** Neighbourhood or town, safe to publish next to a zone. */
  areaLabel: z.string().nullable(),
});
export type GeocodingSuggestion = z.infer<typeof geocodingSuggestionSchema>;
