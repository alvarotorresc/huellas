import { describe, expect, it } from 'vitest';
import { ERROR_MESSAGES } from '../i18n/index.js';
import { LOCALES } from '../locales.js';
import { ERROR_CODES } from './errors.js';

describe('ERROR_MESSAGES', () => {
  it.each(LOCALES)('should have a text for every error code in "%s"', (locale) => {
    const missing = ERROR_CODES.filter((code) => !ERROR_MESSAGES[locale][code]?.trim());

    expect(missing).toEqual([]);
  });

  it.each(LOCALES)('should have no text for a code that does not exist in "%s"', (locale) => {
    const unused = Object.keys(ERROR_MESSAGES[locale]).filter(
      (key) => !(ERROR_CODES as readonly string[]).includes(key),
    );

    expect(unused).toEqual([]);
  });

  it('should list each code once', () => {
    expect(new Set(ERROR_CODES).size).toBe(ERROR_CODES.length);
  });
});
