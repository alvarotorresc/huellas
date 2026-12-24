// What the owner of an animal asks for: profiles, reports and the sightings that
// may be of their animal.
import {
  animalSchema,
  matchDecisionResultSchema,
  ownerLostReportSchema,
  ownerMatchSchema,
  photoSchema,
  revealedContactSchema,
  updatedLostReportSchema,
} from '@huellas/shared';
import type {
  CloseLostReport,
  CreateAnimal,
  CreateLostReport,
  MatchDecisionInput,
  UpdateAnimal,
  UpdateLostReport,
} from '@huellas/shared';
import { z } from 'zod';
import { request } from './client';

const UPLOAD_TIMEOUT_MS = 60_000;
const nothing = z.unknown();

const read = <Schema extends z.ZodType>(path: string, schema: Schema, signal?: AbortSignal) =>
  request(path, { schema, signal, cache: 'no-store' }).then((answer) => answer.data);

const animalPath = (id: string) => `/api/v1/animals/${encodeURIComponent(id)}`;
const reportPath = (id: string) => `/api/v1/lost-reports/${encodeURIComponent(id)}`;
const matchPath = (id: string) => `/api/v1/matches/${encodeURIComponent(id)}`;

export const animals = (signal?: AbortSignal) =>
  read('/api/v1/animals', z.array(animalSchema), signal);

export const createAnimal = (body: CreateAnimal, key: string) =>
  request('/api/v1/animals', {
    method: 'POST',
    body,
    idempotencyKey: key,
    schema: animalSchema,
  }).then((answer) => answer.data);

export const updateAnimal = (id: string, body: UpdateAnimal) =>
  request(animalPath(id), { method: 'PATCH', body, schema: animalSchema }).then(
    (answer) => answer.data,
  );

/** An animal that was not found came home on its own. */
export const cameBack = (id: string) =>
  request(`${animalPath(id)}/came-back`, { method: 'POST', schema: animalSchema }).then(
    (answer) => answer.data,
  );

export async function deleteAnimal(id: string) {
  await request(animalPath(id), { method: 'DELETE', schema: nothing });
}

interface Focal {
  x: number;
  y: number;
}

function photoForm(photo: Blob, focal: Focal): FormData {
  const form = new FormData();
  form.set('focalX', String(focal.x));
  form.set('focalY', String(focal.y));
  form.set('file', photo, 'photo');
  return form;
}

const addPhoto = (path: string, photo: Blob, focal: Focal, key: string) =>
  request(`${path}/photos`, {
    method: 'POST',
    body: photoForm(photo, focal),
    idempotencyKey: key,
    schema: photoSchema,
    timeoutMs: UPLOAD_TIMEOUT_MS,
  }).then((answer) => answer.data);

export const addAnimalPhoto = (id: string, photo: Blob, focal: Focal, key: string) =>
  addPhoto(animalPath(id), photo, focal, key);
export const addReportPhoto = (id: string, photo: Blob, focal: Focal, key: string) =>
  addPhoto(reportPath(id), photo, focal, key);

async function updatePhoto(path: string, photoId: string, focal: Focal) {
  await request(`${path}/photos/${encodeURIComponent(photoId)}`, {
    method: 'PATCH',
    body: { focal },
    schema: photoSchema,
  });
}
async function deletePhoto(path: string, photoId: string) {
  await request(`${path}/photos/${encodeURIComponent(photoId)}`, {
    method: 'DELETE',
    schema: nothing,
  });
}

export const updateAnimalPhoto = (id: string, photoId: string, focal: Focal) =>
  updatePhoto(animalPath(id), photoId, focal);
export const deleteAnimalPhoto = (id: string, photoId: string) =>
  deletePhoto(animalPath(id), photoId);
export const updateReportPhoto = (id: string, photoId: string, focal: Focal) =>
  updatePhoto(reportPath(id), photoId, focal);
export const deleteReportPhoto = (id: string, photoId: string) =>
  deletePhoto(reportPath(id), photoId);

export const reports = (signal?: AbortSignal) =>
  read('/api/v1/lost-reports', z.array(ownerLostReportSchema), signal);

export const report = (id: string, signal?: AbortSignal) =>
  read(reportPath(id), ownerLostReportSchema, signal);

/** Makes a draft, from a profile or from scratch. */
export const createReport = (body: CreateLostReport, key: string) =>
  request('/api/v1/lost-reports', {
    method: 'POST',
    body,
    idempotencyKey: key,
    schema: ownerLostReportSchema,
  }).then((answer) => answer.data);

export const updateReport = (id: string, body: UpdateLostReport) =>
  request(reportPath(id), { method: 'PATCH', body, schema: updatedLostReportSchema }).then(
    (answer) => answer.data,
  );

export async function discardReport(id: string) {
  await request(reportPath(id), { method: 'DELETE', schema: nothing });
}

export const publishReport = (id: string, key: string) =>
  request(`${reportPath(id)}/publish`, {
    method: 'POST',
    idempotencyKey: key,
    schema: ownerLostReportSchema,
  }).then((answer) => answer.data);

export const closeReport = (id: string, body: CloseLostReport) =>
  request(`${reportPath(id)}/close`, { method: 'POST', body, schema: ownerLostReportSchema }).then(
    (answer) => answer.data,
  );

/** "I am still looking": the reminders start over. */
export const renewReport = (id: string) =>
  request(`${reportPath(id)}/renew`, { method: 'POST', schema: ownerLostReportSchema }).then(
    (answer) => answer.data,
  );

export const reopenReport = (id: string) =>
  request(`${reportPath(id)}/reopen`, { method: 'POST', schema: ownerLostReportSchema }).then(
    (answer) => answer.data,
  );

export const updateAnimalFromReport = (id: string) =>
  request(`${reportPath(id)}/update-animal`, { method: 'POST', schema: animalSchema }).then(
    (answer) => answer.data,
  );

export async function setOwnerPhone(id: string, phone: string) {
  await request(`${reportPath(id)}/owner-phone`, {
    method: 'PUT',
    body: { phone },
    schema: nothing,
  });
}
export async function removeOwnerPhone(id: string) {
  await request(`${reportPath(id)}/owner-phone`, { method: 'DELETE', schema: nothing });
}

export const reportMatches = (id: string, signal?: AbortSignal) =>
  read(`${reportPath(id)}/matches`, z.array(ownerMatchSchema), signal);

/** The owner links a sighting they came across; `anyway` after being told it does not fit. */
export const proposeMatch = (reportId: string, sightingId: string, anyway: boolean) =>
  request(`${reportPath(reportId)}/matches`, {
    method: 'POST',
    body: { sightingId, ...(anyway && { acknowledgeMismatch: true }) },
    schema: ownerMatchSchema,
  }).then((answer) => answer.data);

export const decideMatch = (id: string, status: MatchDecisionInput['status']) =>
  request(`${matchPath(id)}/decision`, {
    method: 'POST',
    body: { status },
    schema: matchDecisionResultSchema,
  }).then((answer) => answer.data);

export const matchContact = (id: string, signal?: AbortSignal) =>
  read(`${matchPath(id)}/contact`, revealedContactSchema, signal);

export const applyMatchFields = (id: string, fields: string[]) =>
  request(`${matchPath(id)}/apply-fields`, {
    method: 'POST',
    body: { fields },
    schema: ownerLostReportSchema,
  }).then((answer) => answer.data);
