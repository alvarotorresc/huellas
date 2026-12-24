import { z } from 'zod';

/**
 * Warnings that travel with a response or sit next to a field. Their texts are in
 * `i18n/<locale>/warnings.json`.
 */
export const WARNING_KEYS = [
  'SCAM_WARNING',
  'PHONE_ALREADY_SHARED',
  // For the form of whoever has the animal: only by email can they be asked before
  // their number is given, or take a confirmation back.
  'LEAVE_AN_EMAIL_TOO',
] as const;
export type WarningKey = (typeof WARNING_KEYS)[number];
export const warningKey = z.enum(WARNING_KEYS);
