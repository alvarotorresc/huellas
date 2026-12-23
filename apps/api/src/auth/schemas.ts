import { DEVICE_PLATFORMS } from '@huellas/shared';
import { z } from 'zod';

export const email = z.string().trim().toLowerCase().max(254).pipe(z.email());

export const code = z.string().regex(/^\d{6}$/);

const timeZone = z
  .string()
  .max(64)
  .refine((value) => {
    try {
      new Intl.DateTimeFormat('en', { timeZone: value });
      return true;
    } catch {
      return false;
    }
  });

/** What a client says about itself when it signs in. */
export const device = {
  platform: z.enum(DEVICE_PLATFORMS),
  deviceLabel: z.string().trim().min(1).max(60).optional(),
  timeZone,
};

/** Checked by the captcha service, which has its own errors. */
const captcha = z.string().max(4096).optional();

export const requestSignIn = z.strictObject({ email, captcha });
export const verifyCode = z.strictObject({ email, code, requestId: z.uuid(), ...device });
export const exchangeLink = z.strictObject({ token: z.string().max(200), ...device });
export const verifyReauth = z.strictObject({ code });
export const googleStart = z.strictObject({
  returnTo: z.string().max(512).optional(),
  timeZone: timeZone.default('Europe/Madrid'),
});
export const googleCallback = z.object({
  state: z.string().max(200),
  code: z.string().max(2048).optional(),
});

export type RequestSignIn = z.output<typeof requestSignIn>;
export type VerifyCode = z.output<typeof verifyCode>;
export type ExchangeLink = z.output<typeof exchangeLink>;
export type VerifyReauth = z.output<typeof verifyReauth>;
export type GoogleStart = z.output<typeof googleStart>;
