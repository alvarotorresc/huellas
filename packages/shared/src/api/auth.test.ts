import { describe, expect, it } from 'vitest';
import { googleStartSchema, requestSignInSchema, verifyCodeSchema } from './auth.js';

const device = { platform: 'WEB', timeZone: 'Europe/Madrid' };
const verification = {
  email: ' Ana@Example.TEST ',
  code: '012345',
  requestId: '0198f3a2-7c1e-7b2a-9c3d-2f4a5b6c7d8e',
  ...device,
};

describe('signing in', () => {
  it('should know an address however it was typed', () => {
    expect(requestSignInSchema.parse({ email: ' Ana@Example.TEST ' }).email).toBe(
      'ana@example.test',
    );
    expect(verifyCodeSchema.parse(verification).email).toBe('ana@example.test');
  });

  it.each([
    { code: '12345' },
    { code: '12345a' },
    { requestId: 'mine' },
    { timeZone: 'Europe/Nowhere' },
    { platform: 'TOASTER' },
    { admin: true },
  ])('should refuse %o', (change) => {
    expect(verifyCodeSchema.safeParse({ ...verification, ...change }).success).toBe(false);
  });

  it('should take the zone of Spain when the browser says none', () => {
    expect(googleStartSchema.parse({})).toEqual({ timeZone: 'Europe/Madrid' });
  });
});
