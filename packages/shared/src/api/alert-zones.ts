// The zones somebody wants to hear about. A zone is usually where a person lives,
// so it is only ever answered to its owner.
import { z } from 'zod';
import { limits } from '../catalogs/index.js';
import { ALERT_ZONE_STATUSES } from '../domain/enums.js';
import { containsContact } from '../text/index.js';
import { latLng } from './fields.js';

/**
 * A short name such as "Home". It travels in notifications, which never carry an
 * address or a phone number: so no figures and no contacts.
 */
const name = z
  .string()
  .trim()
  .min(1)
  .max(40)
  .refine((text) => !/\d/.test(text) && !containsContact(text), {
    message: 'Name the place, without figures or contacts',
  });

const fields = {
  name,
  location: latLng,
  radiusMeters: z
    .number()
    .int()
    .min(limits.alertZoneRadiusMeters.min)
    .max(limits.alertZoneRadiusMeters.max),
  /** Tell me about new losses, and about animals seen or found. */
  notifyReports: z.boolean(),
  notifySightings: z.boolean(),
};

const wantsSomething = (zone: { notifyReports?: boolean; notifySightings?: boolean }) =>
  zone.notifyReports !== false || zone.notifySightings !== false;

export const createAlertZoneSchema = z.strictObject(fields).refine(wantsSomething, {
  path: ['notifyReports'],
});
export type CreateAlertZone = z.infer<typeof createAlertZoneSchema>;

export const updateAlertZoneSchema = z
  .strictObject({ ...fields, status: z.enum(ALERT_ZONE_STATUSES) })
  .partial();
export type UpdateAlertZone = z.infer<typeof updateAlertZoneSchema>;

export const alertZoneSchema = z.strictObject({
  id: z.uuid(),
  ...fields,
  status: z.enum(ALERT_ZONE_STATUSES),
});
export type AlertZone = z.infer<typeof alertZoneSchema>;
