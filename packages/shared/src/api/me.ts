// What the signed-in person changes about their account.
import { z } from 'zod';
import { LOCALES } from '../locales.js';
import { accountEmail, emailedCode } from './auth.js';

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
