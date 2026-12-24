// "Sign in with Google" from the Android app: the API gives a number to use once,
// the phone gets a token from Google that carries it, and the API checks it.
import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createHarness } from './testing/app.js';
import type { Client, Harness } from './testing/app.js';
import { startFakeGoogle } from './testing/fake-google.js';
import type { FakeGoogle, TokenGrant } from './testing/fake-google.js';

const gmail = () => `person-${randomUUID()}@gmail.com`;

describe('sign in with Google from the app', { timeout: 30_000 }, () => {
  let google: FakeGoogle;
  let harness: Harness;

  beforeAll(async () => {
    google = await startFakeGoogle();
    harness = await createHarness({ auth: { google: google.config } });
  });
  afterAll(async () => {
    await harness.close();
    await google.close();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const nonceFor = async (client: Client) => {
    const response = await client.post('/api/v1/auth/google/nonce').expect(200);
    return (response.body as { data: { nonce: string } }).data.nonce;
  };
  const send = (client: Client, idToken: string, nonce: string, changes: object = {}) =>
    client
      .post('/api/v1/auth/google/token')
      .send({ idToken, nonce, platform: 'ANDROID', timeZone: 'Europe/Madrid', ...changes });
  const tokenFor = (
    claims: Record<string, unknown>,
    grant: Partial<TokenGrant> = {},
  ): Promise<string> => google.idToken({ claims: { email_verified: true, ...claims }, ...grant });

  /** The whole trip of a phone, with a token saying `claims`. */
  const signIn = async (claims: Record<string, unknown>, grant: Partial<TokenGrant> = {}) => {
    const client = harness.client();
    const nonce = await nonceFor(client);
    return send(client, await tokenFor({ nonce, ...claims }, grant), nonce);
  };
  const userOf = (email: string) => harness.prisma.user.findUnique({ where: { email } });
  const refused = (response: { status: number; body: unknown }) => {
    expect(response.status).toBe(401);
    expect(response.body).toMatchObject({ error: { code: 'INVALID_GOOGLE_TOKEN' } });
  };

  it('should give a number of 32 random bytes, a new one each time', async () => {
    const client = harness.client();

    const first = await client.post('/api/v1/auth/google/nonce').expect(200);
    const second = await nonceFor(client);

    const { nonce } = (first.body as { data: { nonce: string } }).data;
    expect(nonce).toMatch(/^[\w-]{43}$/);
    expect(second).not.toBe(nonce);
    expect(first.headers['cache-control']).toBe('no-store');
  });

  it('should open an Android session, as the code of an email does', async () => {
    const email = gmail();

    const response = await signIn({ sub: `sub-${email}`, email: email.toUpperCase() });

    expect(response.status).toBe(200);
    const { data } = response.body as {
      data: { me: { id: string }; token: string; deviceKey: string; isNewAccount: boolean };
    };
    expect(data).toMatchObject({ isNewAccount: true, me: { email } });
    expect(data.deviceKey).toBeTruthy();
    expect(response.headers['set-cookie']).toBeUndefined();
    expect(response.headers['cache-control']).toBe('no-store');
    await harness.client().get('/api/v1/me').auth(data.token, { type: 'bearer' }).expect(200);
    expect(await userOf(email)).toMatchObject({ googleSubject: `sub-${email}` });
    const session = await harness.prisma.deviceSession.findFirstOrThrow({
      where: { userId: data.me.id },
    });
    expect(session.platform).toBe('ANDROID');
  });

  it('should link the account that already has that email, then know it by subject', async () => {
    const email = gmail();
    const existing = await harness.client().signIn(email);

    const first = await signIn({ sub: `sub-${email}`, email });
    const second = await signIn({ sub: `sub-${email}`, email: gmail() });

    for (const response of [first, second]) {
      expect(response.body).toMatchObject({
        data: { isNewAccount: false, me: { id: existing.userId } },
      });
    }
  });

  it('should not let a second Google identity take over an account', async () => {
    const email = gmail();
    const owner = await signIn({ sub: `first-${email}`, email });
    expect(owner.status).toBe(200);
    const sessions = await harness.prisma.deviceSession.count();

    refused(await signIn({ sub: `second-${email}`, email }));

    expect(await harness.prisma.deviceSession.count()).toBe(sessions);
    expect(await userOf(email)).toMatchObject({ googleSubject: `first-${email}` });
  });

  it('should not give an account to whoever holds the address outside Google', async () => {
    const email = `person@${randomUUID()}.example`;
    await harness.client().signIn(email);

    // An address of a domain Google does not manage proves nothing today.
    refused(await signIn({ sub: email, email }));
    refused(await signIn({ sub: email, email, hd: 'another.example' }));

    expect(await userOf(email)).toMatchObject({ googleSubject: null });
    expect((await signIn({ sub: email, email, hd: email.split('@')[1] })).status).toBe(200);
  });

  it.each([
    ['a signature of another key', {}, { forged: true }],
    ['a signature made with the public key', {}, { algorithm: 'HS256' }],
    ['no signature', {}, { algorithm: 'none' }],
    ['another issuer', {}, { issuer: 'https://evil.example' }],
    ['another audience', {}, { audience: 'other-client' }],
    ['an expired token', {}, { expiresAt: 1_700_000_000 }],
    ['an unverified email', { email_verified: false }, {}],
    ['an email said to be verified in words', { email_verified: 'true' }, {}],
    ['no email', { email: undefined }, {}],
    ['no subject', { sub: undefined }, {}],
    ['no number', { nonce: undefined }, {}],
  ] satisfies [string, Record<string, unknown>, Partial<TokenGrant>][])(
    'should refuse %s',
    async (_name, claims: Record<string, unknown>, grant: Partial<TokenGrant>) => {
      const email = gmail();

      refused(await signIn({ sub: email, email, ...claims }, grant));

      expect(await userOf(email)).toBeNull();
    },
  );

  it('should refuse what is not a token', async () => {
    const client = harness.client();

    refused(await send(client, 'not.a.token', await nonceFor(client)));
  });

  it('should refuse a token asked for with another number, and keep both', async () => {
    const email = gmail();
    const client = harness.client();
    const mine = await nonceFor(client);
    const other = await nonceFor(client);
    const token = await tokenFor({ sub: email, email, nonce: other });

    refused(await send(client, token, mine));

    expect((await send(client, token, other)).status).toBe(200);
  });

  it('should refuse a number the API never gave', async () => {
    const email = gmail();
    const nonce = 'x'.repeat(43);

    refused(await send(harness.client(), await tokenFor({ sub: email, email, nonce }), nonce));
  });

  it('should take each number once, also with another good token', async () => {
    const email = gmail();
    const client = harness.client();
    const nonce = await nonceFor(client);
    const token = await tokenFor({ sub: email, email, nonce });
    expect((await send(client, token, nonce)).status).toBe(200);

    refused(await send(client, token, nonce));
    const another = gmail();
    refused(await send(client, await tokenFor({ sub: another, email: another, nonce }), nonce));

    expect(await userOf(another)).toBeNull();
  });

  it('should open one session for two requests at once with the same number', async () => {
    const email = gmail();
    const client = harness.client();
    const nonce = await nonceFor(client);
    const token = await tokenFor({ sub: email, email, nonce });

    const answers = await Promise.all([1, 2].map(() => send(client, token, nonce).then((a) => a)));

    expect(answers.map(({ status }) => status).sort()).toEqual([200, 401]);
    const user = await userOf(email);
    expect(await harness.prisma.deviceSession.count({ where: { userId: user!.id } })).toBe(1);
  });

  it('should take a number for ten minutes', async () => {
    const email = gmail();
    const client = harness.client();
    const nonce = await nonceFor(client);
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 10 * 60_000 + 1000 });

    refused(await send(client, await tokenFor({ sub: email, email, nonce }), nonce));

    expect(await userOf(email)).toBeNull();
  });

  it('should open no new account while sign-ups are paused', async () => {
    const email = gmail();
    await harness.prisma.systemFlag.upsert({
      where: { key: 'signups.paused' },
      create: { key: 'signups.paused', value: true },
      update: { value: true },
    });
    try {
      const response = await signIn({ sub: email, email });

      expect(response.status).toBe(403);
      expect(response.body).toMatchObject({ error: { code: 'SIGNUPS_PAUSED' } });
    } finally {
      await harness.prisma.systemFlag.delete({ where: { key: 'signups.paused' } });
    }
  });

  it('should limit the numbers and the tries of one connection', async () => {
    const numbers = harness.client();
    for (let i = 0; i < 20; i += 1) await nonceFor(numbers);
    const tries = harness.client();
    for (let i = 0; i < 10; i += 1) await send(tries, 'not.a.token', 'x'.repeat(43));

    for (const request of [
      numbers.post('/api/v1/auth/google/nonce'),
      send(tries, 'not.a.token', 'x'.repeat(43)),
    ]) {
      const response = await request.expect(429);
      expect(response.body).toMatchObject({ error: { code: 'TOO_MANY_REQUESTS' } });
      expect(response.headers['retry-after']).toBeDefined();
    }
  });

  it.each([
    ['no token', { idToken: undefined }],
    ['a huge token', { idToken: 'x'.repeat(9000) }],
    ['a number of another shape', { nonce: 'short' }],
    ['another platform', { platform: 'WEB' }],
    ['no time zone', { timeZone: undefined }],
    ['an unknown field', { email: 'a@example.test' }],
  ])('should not read a request with %s', async (_name, changes) => {
    const response = await send(harness.client(), 'a.b.c', 'x'.repeat(43), changes).expect(400);

    expect(response.body).toMatchObject({ error: { code: 'VALIDATION_ERROR' } });
  });

  it('should be refused from another website', async () => {
    await harness
      .client()
      .post('/api/v1/auth/google/nonce')
      .set('Origin', 'https://evil.example')
      .expect(403);
  });

  it('should be off when it is not configured', async () => {
    const off = await createHarness({ auth: { google: null } });
    try {
      const client = off.client();
      for (const request of [
        client.post('/api/v1/auth/google/nonce'),
        send(client, 'a.b.c', 'x'.repeat(43)),
      ]) {
        const response = await request.expect(503);
        expect(response.body).toMatchObject({ error: { code: 'SERVICE_UNAVAILABLE' } });
      }
    } finally {
      await off.close();
    }
  });

  it('should write no token, number or email in the logs, and keep no number', async () => {
    harness.logs.length = 0;
    const email = gmail();
    const client = harness.client();
    const nonce = await nonceFor(client);
    const token = await tokenFor({ sub: email, email, nonce });
    await send(client, token, nonce).expect(200);
    refused(await send(client, token, nonce));
    const unused = await nonceFor(client);
    const output = harness.logs.join();

    expect(output).toContain('/api/v1/auth/google/token');
    for (const secret of [email, nonce, unused, token]) expect(output).not.toContain(secret);
    // Only a hash of an unused one is stored.
    const stored = await harness.prisma.googleNonce.findMany();
    expect(JSON.stringify(stored)).not.toContain(unused);
  });
});
