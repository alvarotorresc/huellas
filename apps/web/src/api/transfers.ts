// The other side of the handovers: whoever takes an animal to a shelter, and
// whoever adopts one.
import { animalSchema, transferSchema } from '@huellas/shared';
import { request } from './client';

/** "I took it to this shelter." */
export async function requestTransfer(
  sightingId: string,
  shelterId: string,
  sightingToken: string,
) {
  const { data } = await request(`/api/v1/sightings/${encodeURIComponent(sightingId)}/transfers`, {
    method: 'POST',
    body: { shelterId },
    sightingToken,
    schema: transferSchema,
  });
  return data;
}

async function accept(body: { code: string } | { token: string }) {
  const { data } = await request('/api/v1/animal-transfers/accept', {
    method: 'POST',
    body,
    schema: animalSchema,
  });
  return data;
}

/** The profile of the animal of an adoption changes hands, by code or by link. */
export const acceptAnimal = (code: string) => accept({ code });
export const acceptAnimalLink = (token: string) => accept({ token });
