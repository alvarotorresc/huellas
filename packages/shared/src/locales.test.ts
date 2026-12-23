import { describe, expect, it } from 'vitest';
import { DEFAULT_LOCALE, LOCALES, isLocale } from './locales.js';

describe('isLocale', () => {
  it('should accept every supported locale', () => {
    expect(LOCALES.every(isLocale)).toBe(true);
  });

  it('should reject a locale that is not supported', () => {
    expect(isLocale('fr')).toBe(false);
    expect(isLocale(undefined)).toBe(false);
  });

  it('should include the default locale', () => {
    expect(isLocale(DEFAULT_LOCALE)).toBe(true);
  });
});
