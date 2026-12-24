// Signing in, and everything about the account itself.
import { z } from 'zod';
import { request } from './client';

const meSchema = z.object({
  id: z.string(),
  email: z.string().nullable(),
  /** Only to offer the way to the administration, which the API guards itself. */
  isAdmin: z.boolean().optional(),
});
export type Me = z.infer<typeof meSchema>;

const signInSchema = z.object({
  me: meSchema,
  token: z.string().optional(),
  deviceKey: z.string().optional(),
  isNewAccount: z.boolean(),
});
export type SignIn = z.infer<typeof signInSchema>;

const sessionSchema = z.object({
  id: z.string(),
  platform: z.string(),
  deviceLabel: z.string().nullable(),
  originLabel: z.string().nullable(),
  lastUsedAt: z.string(),
  current: z.boolean(),
});
export type SessionDto = z.infer<typeof sessionSchema>;

const previewSchema = z.object({
  reports: z.number(),
  sightings: z.number(),
  animals: z.number(),
  zones: z.number(),
  sheltersLosingLastMember: z.array(z.object({ id: z.string(), name: z.string() })),
});
export type DeletionPreview = z.infer<typeof previewSchema>;

const nothing = z.unknown();

/** What the API wants to know about the device that signs in. */
export const deviceInfo = () => ({
  platform: process.env.BUILD_TARGET === 'static' ? ('ANDROID' as const) : ('WEB' as const),
  timeZone: new Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Madrid',
});

/** Whose a sign-in link is, without using it. */
export async function viewLink(token: string): Promise<string> {
  const { data } = await request('/api/v1/auth/link/view', {
    method: 'POST',
    body: { token },
    schema: z.object({ email: z.string() }),
  });
  return data.email;
}

export async function requestCode(email: string, captcha?: string) {
  const { data } = await request('/api/v1/auth/code', {
    method: 'POST',
    body: { email, captcha },
    schema: z.object({ requestId: z.string() }),
  });
  return data.requestId;
}

export async function requestLink(email: string, captcha?: string) {
  await request('/api/v1/auth/link', { method: 'POST', body: { email, captcha }, schema: nothing });
}

export async function verifyCode(email: string, code: string, requestId: string) {
  const { data } = await request('/api/v1/auth/code/verify', {
    method: 'POST',
    body: { email, code, requestId, ...deviceInfo() },
    schema: signInSchema,
  });
  return data;
}

export async function exchangeLink(token: string) {
  const { data } = await request('/api/v1/auth/link/exchange', {
    method: 'POST',
    body: { token, ...deviceInfo() },
    schema: signInSchema,
  });
  return data;
}

export async function fetchMe(signal?: AbortSignal) {
  const { data } = await request('/api/v1/me', { schema: meSchema, signal, cache: 'no-store' });
  return data;
}

export async function logout() {
  await request('/api/v1/auth/logout', { method: 'POST', schema: nothing });
}

export async function sessions(signal?: AbortSignal) {
  const { data } = await request('/api/v1/me/sessions', {
    schema: z.array(sessionSchema),
    signal,
    cache: 'no-store',
  });
  return data;
}

export async function closeSession(id: string) {
  await request(`/api/v1/me/sessions/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    schema: nothing,
  });
}

export async function closeOtherSessions() {
  await request('/api/v1/me/sessions', { method: 'DELETE', schema: nothing });
}

export async function requestReauthCode() {
  await request('/api/v1/auth/reauth/code', { method: 'POST', schema: nothing });
}

export async function verifyReauth(code: string) {
  await request('/api/v1/auth/reauth/verify', { method: 'POST', body: { code }, schema: nothing });
}

export async function requestEmailChange(newEmail: string) {
  await request('/api/v1/me/email', { method: 'POST', body: { newEmail }, schema: nothing });
}

export async function confirmEmailChange(code: string) {
  const { data } = await request('/api/v1/me/email/confirm', {
    method: 'POST',
    body: { code },
    schema: meSchema,
  });
  return data;
}

export async function deletionPreview(signal?: AbortSignal) {
  const { data } = await request('/api/v1/me/deletion-preview', {
    schema: previewSchema,
    signal,
    cache: 'no-store',
  });
  return data;
}

export async function deleteAccount(confirmFreeze: boolean) {
  await request('/api/v1/me', { method: 'DELETE', body: { confirmFreeze }, schema: nothing });
}
