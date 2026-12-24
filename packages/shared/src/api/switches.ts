// What the administrator can switch off: anonymous publishing, by area or
// everywhere, and new accounts. Nothing an owner depends on has a switch.
import { z } from 'zod';
import { SUSPENSION_SCOPES, SUSPENSION_STATUSES } from '../domain/enums.js';
import { areaLabel, instant, latLng } from './fields.js';

export const SUSPENSION_RADIUS_METERS = { min: 100, max: 200_000 } as const;

export const createSuspensionSchema = z
  .strictObject({
    scope: z.enum(SUSPENSION_SCOPES),
    location: latLng.optional(),
    radiusMeters: z
      .number()
      .int()
      .min(SUSPENSION_RADIUS_METERS.min)
      .max(SUSPENSION_RADIUS_METERS.max)
      .optional(),
    areaLabel: areaLabel.optional(),
    reason: z.string().trim().min(1).max(500),
    endsAt: instant.optional(),
  })
  .refine(
    ({ scope, location, radiusMeters }) =>
      scope === 'AREA'
        ? Boolean(location) && radiusMeters !== undefined
        : !location && radiusMeters === undefined,
    { path: ['scope'], message: 'An area has a centre and a radius, and only an area' },
  );
export type CreateSuspension = z.infer<typeof createSuspensionSchema>;

export const suspensionSchema = z.strictObject({
  id: z.uuid(),
  scope: z.enum(SUSPENSION_SCOPES),
  status: z.enum(SUSPENSION_STATUSES),
  location: latLng.nullable(),
  radiusMeters: z.number().int().nullable(),
  areaLabel: z.string().nullable(),
  reason: z.string(),
  startsAt: instant,
  endsAt: instant.nullable(),
  liftedAt: instant.nullable(),
});
export type Suspension = z.infer<typeof suspensionSchema>;

/** What anybody may know before trying to sign up. */
export const serviceStatusSchema = z.strictObject({ signupsPaused: z.boolean() });
export type ServiceStatus = z.infer<typeof serviceStatusSchema>;

export const setSignupsSchema = z.strictObject({ paused: z.boolean() });
export type SetSignups = z.infer<typeof setSignupsSchema>;

export const signupWaitlistSchema = z.strictObject({
  email: z
    .email()
    .max(254)
    .transform((email) => email.toLowerCase()),
  captcha: z.string().max(4096).optional(),
});
export type SignupWaitlist = z.infer<typeof signupWaitlistSchema>;

/** 0 below the first step, then 1 from 60 %, 2 from 80 % and 3 from 90 %. */
export const SPEND_STEPS_PERCENT = [60, 80, 90] as const;

const gauge = z.strictObject({
  used: z.number(),
  capacity: z.number(),
  percent: z.number().int(),
  level: z.number().int().min(0).max(SPEND_STEPS_PERCENT.length),
});

export const switchesSchema = z.strictObject({
  signups: z.strictObject({
    paused: z.boolean(),
    /** Who paused them: the administrator or the disk filling up. */
    pausedBy: z.enum(['ADMIN', 'SPEND']).nullable(),
  }),
  /** Addresses waiting to hear that sign-ups are open again. */
  waiting: z.number().int(),
  /** Emails of today, and bytes of the disk that holds the photos. */
  mail: gauge,
  disk: gauge,
});
export type Switches = z.infer<typeof switchesSchema>;
