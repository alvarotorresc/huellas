// What anybody may read about the shelters, and saying "I am interested" in one of
// their animals.
import { publicShelterPageSchema, shelterCardSchema } from '@huellas/shared';
import type { AdoptionInterestInput, LatLng } from '@huellas/shared';
import { z } from 'zod';
import { request } from './client';
import type { RequestOptions } from './client';

/** Nearest first. */
export async function shelterDirectory(
  { lat, lng }: LatLng,
  cursor?: string,
  signal?: AbortSignal,
) {
  const query = new URLSearchParams({
    lat: lat.toFixed(4),
    lng: lng.toFixed(4),
    ...(cursor && { cursor }),
  });
  return request(`/api/v1/public/shelters?${query}`, {
    schema: z.array(shelterCardSchema),
    signal,
  });
}

/** The server renders with its own options: no cache and the address of the reader. */
export async function shelterPage(
  id: string,
  options: Pick<RequestOptions<z.ZodType>, 'headers' | 'cache' | 'signal'> = {},
) {
  const { data } = await request(`/api/v1/public/shelters/${encodeURIComponent(id)}`, {
    ...options,
    schema: publicShelterPageSchema,
  });
  return data;
}

export async function sendInterest(code: string, body: AdoptionInterestInput, key: string) {
  await request(`/api/v1/public/animals/${encodeURIComponent(code)}/interests`, {
    method: 'POST',
    body,
    idempotencyKey: key,
    schema: z.unknown(),
  });
}
