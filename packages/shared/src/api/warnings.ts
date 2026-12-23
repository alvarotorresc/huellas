import { z } from 'zod';

/** Warnings that travel with a response. Their texts are in `i18n/<locale>/warnings.json`. */
export const WARNING_KEYS = ['SCAM_WARNING', 'PHONE_ALREADY_SHARED'] as const;
export type WarningKey = (typeof WARNING_KEYS)[number];
export const warningKey = z.enum(WARNING_KEYS);
