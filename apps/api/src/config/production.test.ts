import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { assertProductionValues } from './production.js';

const random = () => randomBytes(32).toString('hex');

const safe = {
  NODE_ENV: 'production',
  APP_SECRET: random(),
  MEDIA_URL_SECRET: random(),
  WEB_SERVER_KEY: random(),
  DATABASE_URL: 'postgresql://huellas_app@db:5432/huellas',
  PGPASSWORD: random(),
  WEB_URL: 'https://pets.test',
  API_URL: 'https://api.pets.test',
  MAIL_FROM: 'no-reply@pets.test',
};

describe('the values of a production start', () => {
  it('should take random keys and real addresses', () => {
    expect(() => assertProductionValues(safe)).not.toThrow();
    expect(() =>
      assertProductionValues({
        ...safe,
        WEB_SERVER_KEY: undefined,
        PGPASSWORD: undefined,
        DATABASE_URL: `postgresql://huellas_app:${random()}@db:5432/huellas`,
      }),
    ).not.toThrow();
  });

  it('should leave the other environments alone', () => {
    expect(() => assertProductionValues({ NODE_ENV: 'development' })).not.toThrow();
  });

  it.each([
    ['APP_SECRET', 'change-me-change-me-change-me-change-me'],
    ['APP_SECRET', 'a'.repeat(64)],
    ['MEDIA_URL_SECRET', '<put a long random value here, please>'],
    ['WEB_SERVER_KEY', 'your-secret-0123456789-0123456789-0123'],
    ['PGPASSWORD', ''],
    ['PGPASSWORD', 'postgres'],
    ['PGPASSWORD', 'replace-me-with-a-password'],
    ['WEB_URL', ''],
    ['WEB_URL', 'http://pets.test'],
    ['WEB_URL', 'https://example.org'],
    ['API_URL', 'https://api.example.com'],
    ['MAIL_FROM', 'no-reply@example.org'],
    ['MAIL_REPLY_TO', 'help@mail.example.net'],
    ['BREVO_API_KEY', 'xxxxxxxxxxxx'],
  ])('should refuse %s set to "%s"', (name, value) => {
    expect(() => assertProductionValues({ ...safe, [name]: value })).toThrow(
      'Unsafe production configuration',
    );
  });

  it('should refuse a key used for two things', () => {
    expect(() => assertProductionValues({ ...safe, MEDIA_URL_SECRET: safe.APP_SECRET })).toThrow(
      'different from each other',
    );
  });

  it('should name what is wrong without showing it', () => {
    const attempt = () => assertProductionValues({ ...safe, APP_SECRET: 'change-me-hunter2' });

    expect(attempt).toThrow('APP_SECRET');
    expect(attempt).not.toThrow('hunter2');
  });
});
