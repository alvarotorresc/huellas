// The signed-in account: what its owner reads of it and what they change.
import { z } from 'zod';
import { DEVICE_PLATFORMS, SHELTER_STATUSES, VERIFICATION_STATUSES } from '../domain/enums.js';
import { LOCALES } from '../locales.js';
import { accountEmail, emailedCode } from './auth.js';
import { instant } from './fields.js';

const minute = z.number().int().min(0).max(1439);

export const updateMeSchema = z.strictObject({
  locale: z.enum(LOCALES).optional(),
  emailOptIn: z.boolean().optional(),
  quietHours: z
    .strictObject({ startMinute: minute, endMinute: minute })
    .refine((hours) => hours.startMinute !== hours.endMinute)
    .nullable()
    .optional(),
  zoneAlertDailyCap: z.number().int().min(3).max(10).optional(),
  preferences: z
    .strictObject({
      reportUpdates: z.boolean(),
      reportReminders: z.boolean(),
      quietDigest: z.boolean(),
    })
    .partial()
    .optional(),
});
export type UpdateMe = z.infer<typeof updateMeSchema>;

export const changeEmailSchema = z.strictObject({ newEmail: accountEmail });
export type ChangeEmail = z.infer<typeof changeEmailSchema>;

export const confirmEmailSchema = z.strictObject({ code: emailedCode });
export type ConfirmEmail = z.infer<typeof confirmEmailSchema>;

/** The signed-in account as its own owner sees it. */
export const meSchema = z.strictObject({
  id: z.uuid(),
  email: z.string().nullable(),
  locale: z.string(),
  countryCode: z.string(),
  emailOptIn: z.boolean(),
  quietHours: z.strictObject({ startMinute: minute, endMinute: minute }).nullable(),
  zoneAlertDailyCap: z.number().int(),
  preferences: z.strictObject({
    reportUpdates: z.boolean(),
    reportReminders: z.boolean(),
    quietDigest: z.boolean(),
  }),
  /** Only to offer the way to the administration, which the API guards itself. */
  isAdmin: z.boolean(),
  shelters: z.array(
    z.strictObject({
      id: z.uuid(),
      name: z.string(),
      status: z.enum(SHELTER_STATUSES),
      verification: z.enum(VERIFICATION_STATUSES).nullable(),
    }),
  ),
});
export type Me = z.infer<typeof meSchema>;

/** What a finished sign-in answers, however it was done. */
export const signInSchema = z.strictObject({
  me: meSchema,
  /** Only for Android: the web receives a cookie that its scripts cannot read. */
  token: z.string().optional(),
  /** Only for Android too: kept after signing out, and sent as `X-Known-Device`. */
  deviceKey: z.string().optional(),
  isNewAccount: z.boolean(),
});
export type SignIn = z.infer<typeof signInSchema>;

/** One of the places where the account is open. */
export const accountSessionSchema = z.strictObject({
  id: z.uuid(),
  platform: z.enum(DEVICE_PLATFORMS),
  deviceLabel: z.string().nullable(),
  originLabel: z.string().nullable(),
  lastUsedAt: instant,
  current: z.boolean(),
});
export type AccountSession = z.infer<typeof accountSessionSchema>;

/** What deleting the account would take with it. */
export const deletionPreviewSchema = z.strictObject({
  reports: z.number().int(),
  sightings: z.number().int(),
  animals: z.number().int(),
  zones: z.number().int(),
  /** Shelters that would be left with nobody to run them, and be frozen. */
  sheltersLosingLastMember: z.array(z.strictObject({ id: z.uuid(), name: z.string() })),
});
export type DeletionPreview = z.infer<typeof deletionPreviewSchema>;
