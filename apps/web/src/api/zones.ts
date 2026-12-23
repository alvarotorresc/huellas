// Alert zones, the hours of silence and what has come into the zones. All of it is
// only ever answered to its owner.
import { alertZoneSchema, zoneAlertSchema } from '@huellas/shared';
import type { CreateAlertZone, UpdateAlertZone, UpdateMe } from '@huellas/shared';
import { z } from 'zod';
import { request } from './client';

const zonePath = (id: string) => `/api/v1/alert-zones/${encodeURIComponent(id)}`;

export const alertZones = (signal?: AbortSignal) =>
  request('/api/v1/alert-zones', {
    schema: z.array(alertZoneSchema),
    signal,
    cache: 'no-store',
  }).then((answer) => answer.data);

export const createAlertZone = (body: CreateAlertZone, key: string) =>
  request('/api/v1/alert-zones', {
    method: 'POST',
    body,
    idempotencyKey: key,
    schema: alertZoneSchema,
  }).then((answer) => answer.data);

export const updateAlertZone = (id: string, body: UpdateAlertZone) =>
  request(zonePath(id), { method: 'PATCH', body, schema: alertZoneSchema }).then(
    (answer) => answer.data,
  );

export async function deleteAlertZone(id: string) {
  await request(zonePath(id), { method: 'DELETE', schema: z.unknown() });
}

const settingsSchema = z.object({
  quietHours: z.object({ startMinute: z.number(), endMinute: z.number() }).nullable(),
});
export type QuietHours = z.infer<typeof settingsSchema>['quietHours'];

export const quietHours = (signal?: AbortSignal) =>
  request('/api/v1/me', { schema: settingsSchema, signal, cache: 'no-store' }).then(
    (answer) => answer.data.quietHours,
  );

export const setQuietHours = (hours: NonNullable<UpdateMe['quietHours']> | null) =>
  request('/api/v1/me', {
    method: 'PATCH',
    body: { quietHours: hours },
    schema: settingsSchema,
  }).then((answer) => answer.data.quietHours);

/** Newest first. `since` keeps only what a grouped notification spoke of. */
export function zoneAlerts(since?: string, signal?: AbortSignal) {
  const query = new URLSearchParams({ limit: '20', ...(since && { since }) });
  return request(`/api/v1/alerts/digest?${query}`, {
    schema: z.array(zoneAlertSchema),
    signal,
    cache: 'no-store',
  }).then((answer) => answer.data);
}
