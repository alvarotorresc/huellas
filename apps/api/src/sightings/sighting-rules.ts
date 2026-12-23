// The rules of a sighting that need no database.
import { updateSightingSchema } from '@huellas/shared';
import type { CreateSighting } from '@huellas/shared';
import { AppError } from '../common/app-error.js';
import type { SightingStatus } from '../generated/prisma/client.js';

/** While a sighting is in one of these, its author can still act on it. */
export const LIVE_STATUSES: readonly SightingStatus[] = ['ACTIVE', 'CONFIRMED'];

/** How long a sighting lives without news, by whether the person has the animal. */
export const EXPIRY_DAYS = { seen: 15, inCustody: 60 } as const;

/** Everything an author can change while nobody has confirmed the sighting. */
export const EDITABLE_FIELDS = [...Object.keys(updateSightingSchema.shape), 'photo'];

/** Answers for a sighting that can no longer be changed. */
export function assertEditable(status: SightingStatus): void {
  if (status === 'WITHDRAWN') throw new AppError('CONTENT_WITHDRAWN', 409);
  if (!LIVE_STATUSES.includes(status)) throw new AppError('SIGHTING_NOT_EDITABLE', 409);
}

/** Changes to any of these can change which reports the sighting resembles. */
export const SCORED_FIELDS: readonly (keyof CreateSighting)[] = [
  'species',
  'colors',
  'breedKey',
  'size',
  'sex',
  'coatLength',
  'collar',
  'collarColor',
  'marks',
  'noMarksSeen',
  'chipNumber',
  'location',
  'occurredAt',
];

/** A clock that runs a little ahead is not the future. */
const CLOCK_SKEW_MS = 5 * 60 * 1000;

export function assertNotInTheFuture(occurredAt: string, publishedAt = new Date()): void {
  if (Date.parse(occurredAt) > publishedAt.getTime() + CLOCK_SKEW_MS) {
    throw new AppError('VALIDATION_ERROR', 400, [{ field: 'occurredAt', code: 'in_the_future' }]);
  }
}
