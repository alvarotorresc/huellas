import { describe, expect, it } from 'vitest';
import { parseEnv } from './env.js';

describe('parseEnv', () => {
  it('should apply the defaults when nothing is set', () => {
    const env = parseEnv({});

    expect(env).toEqual({
      NODE_ENV: 'development',
      API_PORT: 3101,
      CORS_ORIGINS: [],
      LOG_LEVEL: 'info',
    });
  });

  it('should read a list of CORS origins', () => {
    const env = parseEnv({ CORS_ORIGINS: 'http://localhost:3100, https://localhost' });

    expect(env.CORS_ORIGINS).toEqual(['http://localhost:3100', 'https://localhost']);
  });

  it.each(['*', 'https://example.org/path', 'example.org'])(
    'should reject the CORS origin "%s"',
    (value) => {
      expect(() => parseEnv({ CORS_ORIGINS: value })).toThrow(/CORS_ORIGINS/);
    },
  );

  it('should name the invalid variable without printing its value', () => {
    const attempt = () => parseEnv({ API_PORT: 'hunter2' });

    expect(attempt).toThrow(/API_PORT/);
    expect(attempt).not.toThrow(/hunter2/);
  });
});
