import { describe, expect, it } from 'vitest';
import { ERROR_CODES, ERROR_MESSAGES } from './api.js';
import { LOCALES } from './locales.js';

describe('ERROR_MESSAGES', () => {
  it.each(LOCALES)('should have a text for every error code in "%s"', (locale) => {
    for (const code of ERROR_CODES) {
      expect(ERROR_MESSAGES[locale][code]).toBeTruthy();
    }
  });
});
