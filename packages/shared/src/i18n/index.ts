import type { Locale } from '../locales.js';
import esText from './es/text.json' with { type: 'json' };

/** Texts about free text fields. */
export const TEXT_FIELD_TEXTS: Record<Locale, { contactInText: string }> = { es: esText };
