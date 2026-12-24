import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHarness, uniqueEmail } from './testing/app.js';
import type { Harness } from './testing/app.js';

const bearer = { type: 'bearer' } as const;

describe('what the logs keep of an account', { timeout: 30_000 }, () => {
  let harness: Harness;

  beforeAll(async () => {
    harness = await createHarness();
  });
  afterAll(async () => {
    await harness.close();
  });

  it('should hold no email, code, link or session token', async () => {
    harness.logs.length = 0;
    const secrets: string[] = [];
    const client = harness.client();
    const session = await client.signIn();
    secrets.push(session.email, session.token);

    await client.reauthenticate(session);
    secrets.push(await harness.secretFor(session.email, 'REAUTH_CODE'));
    const next = uniqueEmail();
    await client
      .post('/api/v1/me/email')
      .auth(session.token, bearer)
      .send({ newEmail: next })
      .expect(202);
    const change = await harness.secretFor(next, 'EMAIL_CHANGE_CODE');
    await client
      .post('/api/v1/me/email/confirm')
      .auth(session.token, bearer)
      .send({ code: change })
      .expect(200);
    secrets.push(session.deviceKey);
    await harness.client().post('/api/v1/auth/link').send({ email: next }).expect(202);
    const link = await harness.secretFor(next, 'LOGIN_LINK');
    secrets.push(next, change, link, link.split('.')[1]!);
    // The paths that fail write more, so they are walked too.
    await client.verifyCode(next, '000000');
    await client.post('/api/v1/auth/link/exchange').send({ token: link });
    await client
      .post('/api/v1/auth/link/exchange')
      .send({ token: link, platform: 'ANDROID', timeZone: 'Europe/Madrid' })
      .expect(200);
    await client.post('/api/v1/auth/logout').auth(session.token, bearer).expect(204);

    const output = harness.logs.join();
    expect(output).toContain('Account email changed');
    expect(output).toContain('Sign-in code rejected');
    for (const secret of secrets) {
      // A code is six digits, which also turn up inside times and identifiers.
      expect(output).not.toMatch(
        new RegExp(`(?<![\\w-])${secret.replace(/[.+]/g, '\\$&')}(?![\\w-])`),
      );
    }
  });
});
