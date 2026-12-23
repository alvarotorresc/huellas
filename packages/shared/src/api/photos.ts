import { z } from 'zod';

/** Largest upload the API reads. Clients shrink photos well below this. */
export const PHOTO_MAX_BYTES = 8 * 1024 * 1024;

/** Where the face is, from the top left corner: photos are cropped around it, never cut. */
const fraction = z.number().min(0).max(1);
export const focalPoint = z.strictObject({ x: fraction, y: fraction });

export const photoSchema = z.strictObject({
  id: z.uuid(),
  urls: z.strictObject({ thumb: z.string(), medium: z.string(), full: z.string() }),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  focal: focalPoint,
  sensitive: z.boolean(),
});
export type PhotoDto = z.infer<typeof photoSchema>;

/** The fields that travel next to the file in a `multipart/form-data` upload. */
export const photoUploadSchema = z.strictObject({
  focalX: z.coerce.number().pipe(fraction).default(0.5),
  focalY: z.coerce.number().pipe(fraction).default(0.5),
});

export const photoUpdateSchema = z.strictObject({
  position: z.number().int().min(1).max(3).optional(),
  focal: focalPoint.optional(),
});
export type PhotoUpdate = z.infer<typeof photoUpdateSchema>;
