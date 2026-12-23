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

/** The profile of the animal of an adoption changes hands. */
export async function acceptAnimal(code: string) {
  const { data } = await request('/api/v1/animal-transfers/accept', {
    method: 'POST',
    body: { code },
    schema: animalSchema,
  });
  return data;
}
