import { describe, expect, it } from 'vitest';
import { parseEnv } from './env.js';

const DATABASE_URL = 'postgresql://user@localhost:5439/db';

describe('parseEnv', () => {
  it('should apply the defaults when only the required variables are set', () => {
    const env = parseEnv({ DATABASE_URL });

    expect(env).toEqual({
      NODE_ENV: 'development',
      API_PORT: 3101,
      DATABASE_URL,
      CORS_ORIGINS: [],
      LOG_LEVEL: 'info',
    });
  });

  it('should read a list of CORS origins', () => {
    const env = parseEnv({
      DATABASE_URL,
      CORS_ORIGINS: 'http://localhost:3100, https://localhost',
    });

    expect(env.CORS_ORIGINS).toEqual(['http://localhost:3100', 'https://localhost']);
  });

  it.each(['*', 'https://example.org/path', 'example.org'])(
    'should reject the CORS origin "%s"',
    (value) => {
      expect(() => parseEnv({ DATABASE_URL, CORS_ORIGINS: value })).toThrow(/CORS_ORIGINS/);
    },
  );

  it('should fail when the database is missing', () => {
    expect(() => parseEnv({})).toThrow(/DATABASE_URL/);
  });

  it('should require the secret of the published zones in production', () => {
    const production = { DATABASE_URL, NODE_ENV: 'production' };

    expect(() => parseEnv(production)).toThrow(/FUZZ_SECRET/);
    expect(() => parseEnv({ ...production, FUZZ_SECRET: 'short' })).toThrow(/FUZZ_SECRET/);
    expect(parseEnv({ ...production, FUZZ_SECRET: 'x'.repeat(32) }).NODE_ENV).toBe('production');
    expect(parseEnv({ DATABASE_URL, FUZZ_SECRET: '' }).FUZZ_SECRET).toBeUndefined();
  });

  it('should name the invalid variable without printing its value', () => {
    const attempt = () => parseEnv({ DATABASE_URL: 'mysql://user:hunter2@host/db' });

    expect(attempt).toThrow(/DATABASE_URL/);
    expect(attempt).not.toThrow(/hunter2/);
  });
});
