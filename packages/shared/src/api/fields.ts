// Pieces that the schemas of several resources share. Each resource has its own
// file next to this one, with the schemas of what it receives and answers. Use
// `z.strictObject` for both: an unknown field in a request is an error, and an
// unexpected field in a response is a leak.
import { z } from 'zod';
import { containsContact } from '../text/index.js';

/** Free text that other people can read, where contact details do not belong. */
export function publicText(maxLength: number) {
  return z
    .string()
    .trim()
    .max(maxLength)
    .refine((text) => !containsContact(text), { params: { errorCode: 'CONTACT_IN_TEXT' } });
}

export const latLng = z.strictObject({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});
