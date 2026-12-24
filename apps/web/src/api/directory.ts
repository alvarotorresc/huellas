// What anybody may read about the shelters and the animals they offer, and saying
// "I am interested" in one of them.
import {
  adoptionCardSchema,
  publicShelterPageSchema,
  shelterCardSchema,
  shelterPinSchema,
} from '@huellas/shared';
import type { AdoptionInterestInput, LatLng, Species } from '@huellas/shared';
import { z } from 'zod';
import { request } from './client';
import type { RequestOptions } from './client';

/** Nearest first, or only those holding the words `q` in their name or address. */
export async function shelterDirectory(
  { lat, lng, q }: LatLng & { q?: string },
  cursor?: string,
  signal?: AbortSignal,
) {
  const query = new URLSearchParams({
    lat: lat.toFixed(4),
    lng: lng.toFixed(4),
    ...(q && { q }),
    ...(cursor && { cursor }),
  });
  return request(`/api/v1/public/shelters?${query}`, {
    schema: z.array(shelterCardSchema),
    signal,
  });
}

/** Where every shelter is, for the map. */
export async function shelterPins(q?: string, signal?: AbortSignal) {
  const query = new URLSearchParams({ ...(q && { q }) });
  const { data } = await request(`/api/v1/public/shelters/pins?${query}`, {
    schema: z.array(shelterPinSchema),
    signal,
  });
  return data;
}

/** The animals waiting for a home anywhere, the latest first. */
export async function adoptions(
  { species, cursor }: { species?: Species; cursor?: string } = {},
  signal?: AbortSignal,
) {
  const query = new URLSearchParams({ ...(species && { species }), ...(cursor && { cursor }) });
  return request(`/api/v1/public/animals?${query}`, {
    schema: z.array(adoptionCardSchema),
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
