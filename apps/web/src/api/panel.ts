// What a member of a verified shelter does: take animals in, answer transfers,
// offer them for adoption and look after the shelter itself.
import {
  interestSchema,
  memberInvitationSchema,
  photoSchema,
  shelterAnimalSchema,
  shelterMemberSchema,
  shelterSchema,
  shelterSightingSchema,
  shelterTransferSchema,
  transferCodeSchema,
  verificationSchema,
} from '@huellas/shared';
import type {
  CreateShelterAnimal,
  Handover,
  ShelterSightingData,
  UpdateShelter,
  UpdateShelterAnimal,
  VerificationRequestInput,
} from '@huellas/shared';
import { z } from 'zod';
import { request } from './client';

const UPLOAD_TIMEOUT_MS = 60_000;
const nothing = z.unknown();

const read = <Schema extends z.ZodType>(path: string, schema: Schema, signal?: AbortSignal) =>
  request(path, { schema, signal, cache: 'no-store' }).then((answer) => answer.data);

const send = <Schema extends z.ZodType>(
  method: 'POST' | 'PUT' | 'PATCH',
  path: string,
  schema: Schema,
  body?: unknown,
  idempotencyKey?: string,
) => request(path, { method, body, schema, idempotencyKey }).then((answer) => answer.data);

const shelterPath = (id: string) => `/api/v1/shelters/${encodeURIComponent(id)}`;
const animalPath = (shelterId: string, animalId: string) =>
  `${shelterPath(shelterId)}/animals/${encodeURIComponent(animalId)}`;

/** The shelters of the account, and what it is waiting to hear. */
const membershipSchema = z.object({
  shelters: z.array(z.object({ id: z.string(), name: z.string() })),
});

export const memberships = (signal?: AbortSignal) =>
  read('/api/v1/me', membershipSchema, signal).then((me) => me.shelters);

export const invitations = (signal?: AbortSignal) =>
  read('/api/v1/member-invitations', z.array(memberInvitationSchema), signal);

export const acceptInvitation = (id: string) =>
  send('POST', `/api/v1/member-invitations/${encodeURIComponent(id)}/accept`, shelterMemberSchema);

export const myVerifications = (signal?: AbortSignal) =>
  read('/api/v1/verification-requests/mine', z.array(verificationSchema), signal);

export const requestVerification = (body: VerificationRequestInput, key: string) =>
  send('POST', '/api/v1/verification-requests', verificationSchema, body, key);

export const resubmitVerification = (id: string, body: VerificationRequestInput) =>
  send('PUT', `/api/v1/verification-requests/${encodeURIComponent(id)}`, verificationSchema, body);

export const shelterProfile = (id: string, signal?: AbortSignal) =>
  read(shelterPath(id), shelterSchema, signal);

export const updateShelter = (id: string, body: UpdateShelter) =>
  send('PATCH', shelterPath(id), shelterSchema, body);

/** Takes back the change of name, kind or contact that waits to be reviewed. */
export async function withdrawShelterChange(id: string) {
  const { data } = await request(`${shelterPath(id)}/pending-change`, {
    method: 'DELETE',
    schema: shelterSchema,
  });
  return data;
}

export const shelterMembers = (id: string, signal?: AbortSignal) =>
  read(`${shelterPath(id)}/members`, z.array(shelterMemberSchema), signal);

export const inviteMember = (id: string, email: string) =>
  send('POST', `${shelterPath(id)}/members`, shelterMemberSchema, { email });

export async function removeMember(id: string, memberId: string, confirmFreeze: boolean) {
  await request(`${shelterPath(id)}/members/${encodeURIComponent(memberId)}`, {
    method: 'DELETE',
    body: { confirmFreeze },
    schema: nothing,
  });
}

export const intakes = (shelterId: string, signal?: AbortSignal) =>
  read(
    `${shelterPath(shelterId)}/sightings?withMatches=true`,
    z.array(shelterSightingSchema),
    signal,
  );

/** The same key and content publish the animal once, however many times sent. */
export async function publishIntake(
  shelterId: string,
  data: ShelterSightingData,
  photo: Blob | null,
  key: string,
) {
  const form = new FormData();
  form.set('data', JSON.stringify(data));
  if (photo) form.set('photo', photo, 'photo');
  const answer = await request(`${shelterPath(shelterId)}/sightings`, {
    method: 'POST',
    body: form,
    idempotencyKey: key,
    schema: shelterSightingSchema,
    timeoutMs: UPLOAD_TIMEOUT_MS,
  });
  return answer.data;
}

export const closeIntake = (shelterId: string, sightingId: string) =>
  send(
    'POST',
    `${shelterPath(shelterId)}/sightings/${encodeURIComponent(sightingId)}/close`,
    shelterSightingSchema,
  );

/** The answer of the shelter to "it is mine". It can be changed later. */
export const answerClaim = (
  shelterId: string,
  sightingId: string,
  matchId: string,
  answer: 'accept' | 'reject',
) =>
  send(
    'POST',
    `${shelterPath(shelterId)}/sightings/${encodeURIComponent(sightingId)}/claims/${encodeURIComponent(matchId)}/${answer}`,
    shelterSightingSchema,
  );

export const shelterTransfers = (shelterId: string, signal?: AbortSignal) =>
  read(`${shelterPath(shelterId)}/transfers`, z.array(shelterTransferSchema), signal);

const transferPath = (transferId: string) => `/api/v1/transfers/${encodeURIComponent(transferId)}`;

/** A yes names what was read about the animal. */
export const acceptTransfer = (transferId: string, version: string) =>
  send('POST', `${transferPath(transferId)}/accept`, shelterTransferSchema, { version });

export const rejectTransfer = (transferId: string) =>
  send('POST', `${transferPath(transferId)}/reject`, shelterTransferSchema);

export const handOver = (shelterId: string, body: Handover, key: string) =>
  send('POST', `${shelterPath(shelterId)}/transfers/handover`, shelterTransferSchema, body, key);

export const shelterAnimals = (shelterId: string, signal?: AbortSignal) =>
  read(`${shelterPath(shelterId)}/animals`, z.array(shelterAnimalSchema), signal);

export const createShelterAnimal = (shelterId: string, body: CreateShelterAnimal, key: string) =>
  send('POST', `${shelterPath(shelterId)}/animals`, shelterAnimalSchema, body, key);

export const updateShelterAnimal = (
  shelterId: string,
  animalId: string,
  body: UpdateShelterAnimal,
) => send('PATCH', animalPath(shelterId, animalId), shelterAnimalSchema, body);

export async function addShelterAnimalPhoto(
  shelterId: string,
  animalId: string,
  photo: Blob,
  key: string,
) {
  const form = new FormData();
  form.set('file', photo, 'photo');
  const answer = await request(`${animalPath(shelterId, animalId)}/photos`, {
    method: 'POST',
    body: form,
    idempotencyKey: key,
    schema: photoSchema,
    timeoutMs: UPLOAD_TIMEOUT_MS,
  });
  return answer.data;
}

export const updateShelterAnimalPhoto = (
  shelterId: string,
  animalId: string,
  photoId: string,
  focal: { x: number; y: number },
) =>
  send(
    'PATCH',
    `${animalPath(shelterId, animalId)}/photos/${encodeURIComponent(photoId)}`,
    photoSchema,
    {
      focal,
    },
  );

export const interests = (shelterId: string, animalId: string, signal?: AbortSignal) =>
  read(`${animalPath(shelterId, animalId)}/interests`, z.array(interestSchema), signal);

/** Replaces any code given before. */
export const transferCode = (shelterId: string, animalId: string, adopterEmail?: string) =>
  send(
    'POST',
    `${animalPath(shelterId, animalId)}/transfer-code`,
    transferCodeSchema,
    adopterEmail ? { adopterEmail } : {},
  );
