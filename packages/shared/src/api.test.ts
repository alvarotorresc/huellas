import { describe, expect, it } from 'vitest';
import { ERROR_CODES, ERROR_MESSAGES } from './api.js';
import { appConfig } from './app-config.js';
import { LOCALES } from './locales.js';

describe('ERROR_MESSAGES', () => {
  it.each(LOCALES)('should have a text for every error code in "%s"', (locale) => {
    for (const code of ERROR_CODES) {
      expect(ERROR_MESSAGES[locale][code]).toBeTruthy();
    }
  });
});

describe('appConfig', () => {
  it('should use an identifier that Android accepts', () => {
    expect(appConfig.applicationId).toMatch(/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/);
  });
});
