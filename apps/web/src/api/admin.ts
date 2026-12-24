// What the administrator asks for. The API answers nobody else, and only after the
// second factor.
import {
  accessedContactSchema,
  caseDetailSchema,
  caseSummarySchema,
  metricsSchema,
  revealEntrySchema,
  shelterSchema,
  suspensionSchema,
  switchesSchema,
  verificationSchema,
} from '@huellas/shared';
import type { CaseKind, CreateSuspension, ResolveCase } from '@huellas/shared';
import { z } from 'zod';
import { request } from './client';
import { API_URL } from './config';
import { credentialHeaders } from './credentials';

const nothing = z.unknown();

const read = <Schema extends z.ZodType>(path: string, schema: Schema, signal?: AbortSignal) =>
  request(path, { schema, signal, cache: 'no-store' }).then((answer) => answer.data);

const send = <Schema extends z.ZodType>(
  method: 'POST' | 'PUT',
  path: string,
  schema: Schema,
  body?: unknown,
) => request(path, { method, body, schema }).then((answer) => answer.data);

const ADMIN = '/api/v1/admin';
const casePath = (kind: CaseKind, id: string) => `${ADMIN}/cases/${kind}/${encodeURIComponent(id)}`;

export const enrollSecondFactor = () =>
  send(
    'POST',
    `${ADMIN}/second-factor/enroll`,
    z.object({ otpauthUri: z.string(), recoveryCodes: z.array(z.string()) }),
  );
export const confirmSecondFactor = (code: string) =>
  send('POST', `${ADMIN}/second-factor/confirm`, nothing, { code });
export const verifySecondFactor = (code: string) =>
  send('POST', `${ADMIN}/second-factor/verify`, nothing, { code });

export const cases = (cursor?: string, signal?: AbortSignal) =>
  request(`${ADMIN}/cases${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`, {
    schema: z.array(caseSummarySchema),
    signal,
    cache: 'no-store',
  });

export const caseDetail = (kind: CaseKind, id: string, signal?: AbortSignal) =>
  read(casePath(kind, id), caseDetailSchema, signal);

export const claimCase = (kind: CaseKind, id: string) =>
  send('POST', `${casePath(kind, id)}/claim`, nothing);
export const resolveCase = (kind: CaseKind, id: string, body: ResolveCase) =>
  send('POST', `${casePath(kind, id)}/resolve`, nothing, body);
export const restoreCase = (kind: CaseKind, id: string, note: string) =>
  send('POST', `${casePath(kind, id)}/restore`, nothing, { note });

/** Puts back what a shelter closed after accepting a claim that was false. */
export const reopenSighting = (sightingId: string, note: string) =>
  send('POST', `${ADMIN}/sightings/${encodeURIComponent(sightingId)}/reopen`, nothing, { note });

/** Writes down that it was read, and why. */
export const readContact = (sightingId: string, reason: string) =>
  send(
    'POST',
    `${ADMIN}/sightings/${encodeURIComponent(sightingId)}/contact-access`,
    accessedContactSchema,
    { reason },
  );

export const reveals = (query: { userId: string }, signal?: AbortSignal) =>
  read(`${ADMIN}/reveals?userId=${query.userId}`, z.array(revealEntrySchema), signal);

/**
 * A photo of a case, which only answers to the session: an `<img>` cannot send the
 * token of the packaged app, so it is read here and drawn from memory.
 */
export async function casePhoto(path: string, signal?: AbortSignal): Promise<Blob> {
  const response = await fetch(new URL(path, API_URL), {
    headers: Object.fromEntries(credentialHeaders()),
    credentials: 'include',
    signal,
    cache: 'no-store',
  });
  if (!response.ok) throw new Error(String(response.status));
  return response.blob();
}

export const verificationQueue = (signal?: AbortSignal) =>
  read(`${ADMIN}/verification-requests`, z.array(verificationSchema), signal);
export const approveVerification = (id: string, version: string) =>
  send('POST', `${ADMIN}/verification-requests/${id}/approve`, verificationSchema, { version });
export const rejectVerification = (id: string, reason: string) =>
  send('POST', `${ADMIN}/verification-requests/${id}/reject`, verificationSchema, { reason });
export const reactivateShelter = (id: string, inviteEmail: string) =>
  send('POST', `${ADMIN}/shelters/${id}/reactivate`, shelterSchema, { inviteEmail });

export const switches = (signal?: AbortSignal) =>
  read(`${ADMIN}/system-flags`, switchesSchema, signal);
export const setSignups = (paused: boolean) =>
  send('PUT', `${ADMIN}/system-flags/signups`, nothing, { paused });

export const suspensions = (signal?: AbortSignal) =>
  read(`${ADMIN}/suspensions`, z.array(suspensionSchema), signal);
export const startSuspension = (body: CreateSuspension) =>
  send('POST', `${ADMIN}/suspensions`, suspensionSchema, body);
export const liftSuspension = (id: string) =>
  send('POST', `${ADMIN}/suspensions/${id}/lift`, suspensionSchema);

export const metrics = (from: string | undefined, signal?: AbortSignal) =>
  read(`${ADMIN}/metrics${from ? `?from=${encodeURIComponent(from)}` : ''}`, metricsSchema, signal);

const auditEntrySchema = z.object({
  id: z.string(),
  adminUserId: z.string(),
  action: z.string(),
  targetType: z.string(),
  targetId: z.string().nullable(),
  reason: z.string().nullable(),
  createdAt: z.string(),
});
export type AuditEntry = z.infer<typeof auditEntrySchema>;

export const auditLog = (cursor?: string, signal?: AbortSignal) =>
  request(`${ADMIN}/audit-log${cursor ? `?cursor=${cursor}` : ''}`, {
    schema: z.array(auditEntrySchema),
    signal,
    cache: 'no-store',
  });
