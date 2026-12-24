// Publishing a sighting and acting on one's own.
import {
  authorSightingSchema,
  createdSightingSchema,
  sightingSessionSchema,
} from '@huellas/shared';
import type { CreateSighting, UpdateSighting } from '@huellas/shared';
import { z } from 'zod';
import { request } from './client';

const UPLOAD_TIMEOUT_MS = 60_000;

/** What travels: the shared schema turns this into a `CreateSighting` on arrival. */
export type SightingInput = Omit<CreateSighting, 'comment' | 'areaLabel'> & {
  comment?: string | null;
  areaLabel?: string | null;
};

/** The same key and content give the same sighting, however many times it is sent. */
export async function publishSighting(data: SightingInput, photo: Blob | null, key: string) {
  const form = new FormData();
  form.set('data', JSON.stringify(data));
  if (photo) form.set('photo', photo, 'photo');
  const answer = await request('/api/v1/sightings', {
    method: 'POST',
    body: form,
    idempotencyKey: key,
    schema: createdSightingSchema,
    timeoutMs: UPLOAD_TIMEOUT_MS,
  });
  return answer.data;
}

const own = (id: string) => `/api/v1/sightings/${encodeURIComponent(id)}`;

export async function linkSighting(id: string, reportCodes: string[], sightingToken: string) {
  const { data } = await request(`${own(id)}/links`, {
    method: 'POST',
    body: { reportCodes },
    sightingToken,
    schema: authorSightingSchema,
  });
  return data;
}

export async function ownSighting(id: string, sightingToken: string) {
  const { data } = await request(own(id), { sightingToken, schema: authorSightingSchema });
  return data;
}

export async function updateSighting(id: string, changes: UpdateSighting, sightingToken: string) {
  const { data } = await request(own(id), {
    method: 'PATCH',
    body: changes,
    sightingToken,
    schema: authorSightingSchema,
  });
  return data;
}

export async function closeSighting(id: string, sightingToken: string) {
  const { data } = await request(`${own(id)}/close`, {
    method: 'POST',
    sightingToken,
    schema: authorSightingSchema,
  });
  return data;
}

/** "It is still with me": the days start over. */
export async function renewSighting(id: string, sightingToken: string) {
  const { data } = await request(`${own(id)}/renew`, {
    method: 'POST',
    sightingToken,
    schema: authorSightingSchema,
  });
  return data;
}

export async function setSightingPhoto(
  id: string,
  photo: Blob,
  focal: { x: number; y: number },
  sightingToken: string,
) {
  const form = new FormData();
  form.set('focalX', String(focal.x));
  form.set('focalY', String(focal.y));
  form.set('photo', photo, 'photo');
  const { data } = await request(`${own(id)}/photo`, {
    method: 'PUT',
    body: form,
    sightingToken,
    schema: authorSightingSchema,
    timeoutMs: UPLOAD_TIMEOUT_MS,
  });
  return data;
}

export async function deleteSightingPhoto(id: string, sightingToken: string) {
  await request(`${own(id)}/photo`, { method: 'DELETE', sightingToken, schema: z.unknown() });
}

export async function exchangeSightingLink(token: string) {
  const { data } = await request('/api/v1/auth/sighting-link/exchange', {
    method: 'POST',
    body: { token },
    schema: sightingSessionSchema,
  });
  return data;
}

export async function requestSightingLink(email: string, captcha: string) {
  await request('/api/v1/sightings/magic-link', {
    method: 'POST',
    body: { email, captcha },
    schema: z.unknown(),
  });
}
