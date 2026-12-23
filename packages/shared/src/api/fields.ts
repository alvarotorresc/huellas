// Pieces that the schemas of several resources share. Each resource has its own
// file next to this one, with the schemas of what it receives and answers. Use
// `z.strictObject` for both: an unknown field in a request is an error, and an
// unexpected field in a response is a leak.
import { z } from 'zod';
import { LOCATION_SOURCES } from '../domain/enums.js';
import { containsContact } from '../text/index.js';

/** Free text that other people can read, where contact details do not belong. */
export function publicText(maxLength: number) {
  return z
    .string()
    .trim()
    .max(maxLength)
    .refine((text) => !containsContact(text), { params: { errorCode: 'CONTACT_IN_TEXT' } });
}

/** Like `publicText`, where an empty answer means "I do not say". */
export const optionalText = (maxLength: number) =>
  publicText(maxLength)
    .transform((text) => text || null)
    .nullable();

/**
 * The neighbourhood or town shown next to a published zone. Numbers are refused:
 * a street number would give away the exact place that the zone hides.
 */
export const areaLabel = optionalText(80).refine((label) => !label || !/\d/.test(label), {
  message: 'Name a neighbourhood or a town, not an address',
});

export const latLng = z.strictObject({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

/** A point as the person gives it: from their device or typed as an address. */
export const locationInput = latLng.extend({ source: z.enum(LOCATION_SOURCES) });
export type LocationInput = z.infer<typeof locationInput>;

/** Radius of the zone that is published instead of a point. */
export const PUBLIC_RADIUS_METERS = 500 as const;

export const publicZone = latLng.extend({ radiusMeters: z.literal(PUBLIC_RADIUS_METERS) });
export type PublicZone = z.infer<typeof publicZone>;

/** A date and time with its time zone. */
export const instant = z.iso.datetime({ offset: true });

/** A phone number in E.164, however it was spaced. */
export const phoneNumber = z
  .string()
  .max(30)
  .transform((value) => value.replace(/[\s().-]/g, ''))
  .pipe(z.string().regex(/^\+[1-9]\d{7,14}$/));

/** A field of a `multipart/form-data` request that carries JSON. */
export function jsonField<Schema extends z.ZodType>(schema: Schema) {
  return z
    .string()
    .transform((text, context): unknown => {
      try {
        return JSON.parse(text);
      } catch {
        context.addIssue({ code: 'custom', message: 'Invalid JSON' });
        return z.NEVER;
      }
    })
    .pipe(schema);
}
