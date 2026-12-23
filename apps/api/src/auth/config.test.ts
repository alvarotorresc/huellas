import { describe, expect, it } from 'vitest';
import { parseAuthConfig } from './config.js';

describe('the configuration of accounts', () => {
  it('should work on a development machine with nothing set', () => {
    expect(parseAuthConfig({ GOOGLE_CLIENT_ID: '', WEB_URL: '' })).toMatchObject({
      webUrl: 'http://localhost:3100',
      apiUrl: 'http://localhost:3101',
      google: null,
      codeSeconds: 600,
      linkSeconds: 7200,
      attempts: 5,
      lockSeconds: 900,
      sessionSeconds: 180 * 24 * 60 * 60,
      dailyEmails: 200,
      reservedEmails: 50,
    });
  });

  it('should turn Google on only with both halves of its credentials', () => {
    expect(parseAuthConfig({ GOOGLE_CLIENT_ID: 'id' }).google).toBeNull();
    expect(
      parseAuthConfig({ GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 'secret' }).google,
    ).toMatchObject({ clientId: 'id', tokenUrl: 'https://oauth2.googleapis.com/token' });
  });

  it('should demand the public addresses in production', () => {
    const production = { NODE_ENV: 'production', WEB_URL: 'https://a.example' };

    expect(() => parseAuthConfig(production)).toThrow('required in production');
    expect(parseAuthConfig({ ...production, API_URL: 'https://b.example' }).apiUrl).toBe(
      'https://b.example',
    );
  });

  it.each([{ WEB_URL: 'https://a.example/app' }, { SIGN_IN_CODE_MINUTES: '0' }])(
    'should refuse %j, naming the variable',
    (source) => {
      expect(() => parseAuthConfig(source)).toThrow(Object.keys(source)[0]);
    },
  );
});
