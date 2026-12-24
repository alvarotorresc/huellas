// What the client sends to sign in, to prove who it is again and to start "Sign in
// with Google", and what those steps answer. What answers with the account itself
// is in `me.ts`.
import { z } from 'zod';
import { DEVICE_PLATFORMS } from '../domain/enums.js';

/** An address as an account is known by. */
export const accountEmail = z.string().trim().toLowerCase().max(254).pipe(z.email());

/** The six digits of an emailed code. */
export const emailedCode = z.string().regex(/^\d{6}$/);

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
const device = {
  platform: z.enum(DEVICE_PLATFORMS),
  deviceLabel: z.string().trim().min(1).max(60).optional(),
  timeZone,
};

/** `POST /auth/code` and `/auth/link`. The captcha service has its own errors. */
export const requestSignInSchema = z.strictObject({
  email: accountEmail,
  captcha: z.string().max(4096).optional(),
});
export type RequestSignIn = z.infer<typeof requestSignInSchema>;

/** `requestId` is what asking for the code answered. */
export const verifyCodeSchema = z.strictObject({
  email: accountEmail,
  code: emailedCode,
  requestId: z.uuid(),
  ...device,
});
export type VerifyCode = z.infer<typeof verifyCodeSchema>;

export const exchangeLinkSchema = z.strictObject({ token: z.string().max(200), ...device });
export type ExchangeLink = z.infer<typeof exchangeLinkSchema>;

/** Asking whose a link is, before anybody is signed in with it. */
export const viewLinkSchema = z.strictObject({ token: z.string().max(200) });
export type ViewLink = z.infer<typeof viewLinkSchema>;

export const verifyReauthSchema = z.strictObject({ code: emailedCode });
export type VerifyReauth = z.infer<typeof verifyReauthSchema>;

/**
 * `POST /auth/google/token`: the token Google gave the phone, and the number it
 * was asked for with, which `POST /auth/google/nonce` gave. The web never sends
 * this: it goes to Google itself.
 */
export const googleTokenSchema = z.strictObject({
  ...device,
  platform: z.literal('ANDROID'),
  idToken: z.string().min(1).max(8192),
  nonce: z.string().regex(/^[\w-]{43}$/),
});
export type GoogleToken = z.infer<typeof googleTokenSchema>;

/** The query of the address the browser goes to. */
export const googleStartSchema = z.strictObject({
  returnTo: z.string().max(512).optional(),
  timeZone: timeZone.default('Europe/Madrid'),
});
export type GoogleStart = z.infer<typeof googleStartSchema>;

/** What asking for a code answers: which request it is, to type the code against. */
export const codeRequestedSchema = z.strictObject({ requestId: z.uuid() });
export type CodeRequested = z.infer<typeof codeRequestedSchema>;

/** Whose a link is. */
export const linkOwnerSchema = z.strictObject({ email: z.string() });
export type LinkOwner = z.infer<typeof linkOwnerSchema>;

/** The number that the token the phone asks Google for has to carry. */
export const googleNonceSchema = z.strictObject({ nonce: z.string() });
export type GoogleNonce = z.infer<typeof googleNonceSchema>;

/** A new token for a client that keeps its own; a browser gets a new cookie. */
export const sessionRefreshSchema = z.strictObject({ token: z.string().optional() });
export type SessionRefresh = z.infer<typeof sessionRefreshSchema>;
