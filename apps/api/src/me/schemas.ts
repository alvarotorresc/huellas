import { LOCALES } from '@huellas/shared';
import { z } from 'zod';

const minute = z.number().int().min(0).max(1439);

export const updateMe = z.strictObject({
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

export const changeEmail = z.strictObject({
  newEmail: z.string().trim().toLowerCase().max(254).pipe(z.email()),
});

export const confirmEmail = z.strictObject({ code: z.string().regex(/^\d{6}$/) });

export type UpdateMe = z.output<typeof updateMe>;
export type ChangeEmail = z.output<typeof changeEmail>;
export type ConfirmEmail = z.output<typeof confirmEmail>;
