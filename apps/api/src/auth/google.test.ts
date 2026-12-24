import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { safeReturnPath } from './google.service.js';
import { createHarness, WEB_URL } from './testing/app.js';
import type { Client, Harness } from './testing/app.js';
import { startFakeGoogle } from './testing/fake-google.js';
import type { FakeGoogle, Grant } from './testing/fake-google.js';
import { LIMITS } from '../rate-limit/index.js';

const gmail = () => `person-${randomUUID()}@gmail.com`;

describe('sign in with Google', { timeout: 30_000 }, () => {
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

  /** Presses the button: where the browser is sent and what it keeps. */
  const press = async (client: Client, query = '') => {
    const response = await client.get(`/api/v1/auth/google${query}`).expect(303);
    const url = new URL(response.headers.location as string);
    const [cookie] = response.headers['set-cookie'] as unknown as string[];
    return { url, params: url.searchParams, setCookie: cookie!, cookie: cookie!.split(';')[0]! };
  };
  const callback = (client: Client, cookie: string, query: Record<string, string>) =>
    client
      .get(`/api/v1/auth/google/callback?${new URLSearchParams(query).toString()}`)
      .set('Cookie', cookie)
      .expect(303);

  /** The whole trip, with a token saying `claims`. */
  const signIn = async (
    claims: Record<string, unknown>,
    grant: Partial<Grant> = {},
    query = '',
  ) => {
    const client = harness.client();
    const { params, cookie } = await press(client, query);
    const code = google.grant({
      challenge: params.get('code_challenge')!,
      claims: { nonce: params.get('nonce'), email_verified: true, ...claims },
      ...grant,
    });
    const response = await callback(client, cookie, { state: params.get('state')!, code });
    const cookies = response.headers['set-cookie'] as unknown as string[];
    return {
      location: response.headers.location as string,
      session: cookies.find((item) => item.startsWith('__Host-session='))?.split(';')[0],
    };
  };
  const me = (cookie: string) => harness.client().get('/api/v1/me').set('Cookie', cookie);
  const userOf = (email: string) => harness.prisma.user.findUnique({ where: { email } });

  const refused = async (
    result: Promise<{ location: string; session?: string }>,
    email: string,
  ) => {
    const { location, session } = await result;
    expect(location).toBe(`${WEB_URL}/?authError=INVALID_GOOGLE_TOKEN`);
    expect(session).toBeUndefined();
    expect(await userOf(email)).toBeNull();
  };

  it('should leave for Google asking for the email only, with PKCE', async () => {
    const { url, params, setCookie } = await press(harness.client());

    expect(`${url.origin}${url.pathname}`).toBe(google.config.authorizationUrl);
    expect(Object.fromEntries(params)).toMatchObject({
      client_id: 'test-client',
      redirect_uri: 'http://localhost:3101/api/v1/auth/google/callback',
      response_type: 'code',
      scope: 'openid email',
      code_challenge_method: 'S256',
    });
    for (const name of ['state', 'nonce', 'code_challenge']) {
      expect(params.get(name)).toMatch(/^[\w-]{43}$/);
    }
    expect(setCookie).toMatch(/^__Host-google-flow=/);
    for (const flag of ['HttpOnly', 'Secure', 'SameSite=Lax', 'Path=/;']) {
      expect(setCookie).toContain(flag);
    }
    expect((await press(harness.client())).params.get('state')).not.toBe(params.get('state'));
  });

  it('should create the account, open a web session and return to the page', async () => {
    const email = gmail();

    const { location, session } = await signIn(
      { sub: `sub-${email}`, email: email.toUpperCase() },
      {},
      '?returnTo=%2Freports%3Ftab%3Dmine',
    );

    expect(location).toBe(`${WEB_URL}/reports?tab=mine`);
    await me(session!).expect(200);
    expect(await userOf(email)).toMatchObject({ googleSubject: `sub-${email}` });
    // The secret and the verifier go from server to server, never through the browser.
    expect(google.exchanges.at(-1)?.get('code_verifier')).toMatch(/^[\w-]{43}$/);
  });

  it('should link the account that already has that email, then know it by subject', async () => {
    const email = gmail();
    const existing = await harness.client().signIn(email);

    const first = await signIn({ sub: `sub-${email}`, email });
    const second = await signIn({ sub: `sub-${email}`, email });

    for (const { session } of [first, second]) {
      const response = await me(session!).expect(200);
      expect(response.body).toMatchObject({ data: { id: existing.userId } });
    }
  });

  it('should answer for a hosted domain when Google says it is its own', async () => {
    const email = `person@${randomUUID()}.example`;

    const { session } = await signIn({ sub: email, email, hd: email.split('@')[1] });

    expect(session).toBeDefined();
  });

  it('should not let a second Google identity take over an address', async () => {
    const email = gmail();
    await signIn({ sub: `first-${email}`, email });

    const { location, session } = await signIn({ sub: `second-${email}`, email });

    expect(location).toContain('INVALID_GOOGLE_TOKEN');
    expect(session).toBeUndefined();
  });

  it.each([
    ['an unverified email', { email_verified: false }, {}],
    ['an email of a domain Google does not manage', { email: 'x@example.test' }, {}],
    ['a hosted domain that is not the one of the email', { email: 'x@b.test', hd: 'a.test' }, {}],
    ['another nonce', { nonce: 'other' }, {}],
    ['no subject', { sub: undefined }, {}],
    ['no email', { email: undefined }, {}],
    ['another audience', {}, { audience: 'other-client' }],
    ['another issuer', {}, { issuer: 'https://evil.example' }],
    ['an expired token', {}, { expiresAt: 1_700_000_000 }],
    ['a signature of another key', {}, { forged: true }],
  ] satisfies [string, Record<string, unknown>, Partial<Grant>][])(
    'should refuse %s',
    async (_name, claims: Record<string, unknown>, grant) => {
      const email = gmail();
      const named = typeof claims.email === 'string' ? claims.email : email;

      await refused(signIn({ sub: email, email, ...claims }, grant), named);
    },
  );

  it('should refuse a code another browser asked for', async () => {
    const email = gmail();
    const attacker = await press(harness.client());
    const code = google.grant({
      challenge: attacker.params.get('code_challenge')!,
      claims: { nonce: attacker.params.get('nonce'), sub: email, email, email_verified: true },
    });
    const victim = harness.client();
    const mine = await press(victim);

    // The attacker's code under the victim's flow: the state is not theirs.
    for (const [cookie, state] of [
      [mine.cookie, attacker.params.get('state')!],
      ['', attacker.params.get('state')!],
      [`${attacker.cookie}x`, attacker.params.get('state')!],
    ] as const) {
      const response = await callback(victim, cookie, { state, code });
      expect(response.headers.location).toContain('authError=INVALID_GOOGLE_TOKEN');
    }
    // And with the victim's state, PKCE stops it at Google.
    const response = await callback(victim, mine.cookie, {
      state: mine.params.get('state')!,
      code,
    });
    expect(response.headers.location).toContain('authError=INVALID_GOOGLE_TOKEN');
    expect(await userOf(email)).toBeNull();
  });

  it('should not let another page use up the tries, nor the flow under way', async () => {
    const email = gmail();
    const client = harness.client();
    const { params, cookie } = await press(client);
    // What a page of somebody else can make the browser load, again and again.
    for (let index = 0; index < LIMITS.googlePerOrigin.limit + 2; index += 1) {
      const forged = await callback(client, cookie, { state: 'forged', code: 'any' });
      expect(forged.headers.location).toContain('authError=INVALID_GOOGLE_TOKEN');
      expect(forged.headers['set-cookie']).toBeUndefined();
    }
    const code = google.grant({
      challenge: params.get('code_challenge')!,
      claims: { nonce: params.get('nonce'), sub: email, email, email_verified: true },
    });

    const response = await callback(client, cookie, { state: params.get('state')!, code });

    expect(response.headers.location).not.toContain('authError');
    expect(await userOf(email)).not.toBeNull();
  });

  it('should not take a tampered flow', async () => {
    const client = harness.client();
    const { params, cookie } = await press(client);
    const [name, value] = cookie.split('=') as [string, string];
    const [payload, mac] = decodeURIComponent(value).split('.') as [string, string];
    const content = JSON.parse(Buffer.from(payload, 'base64url').toString()) as object;
    const forged = Buffer.from(
      JSON.stringify({ ...content, returnTo: 'https://evil.example' }),
    ).toString('base64url');

    const response = await callback(client, `${name}=${forged}.${mac}`, {
      state: params.get('state')!,
      code: 'any',
    });

    expect(response.headers.location).toBe(`${WEB_URL}/?authError=INVALID_GOOGLE_TOKEN`);
  });

  it('should give the person ten minutes', async () => {
    const client = harness.client();
    const { params, cookie } = await press(client);
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 10 * 60_000 + 1000 });

    const response = await callback(client, cookie, { state: params.get('state')!, code: 'any' });

    expect(response.headers.location).toContain('authError=INVALID_GOOGLE_TOKEN');
  });

  it('should return quietly when the person says no on Google', async () => {
    const client = harness.client();
    const { params, cookie } = await press(client, '?returnTo=%2Fenter');

    const response = await callback(client, cookie, {
      state: params.get('state')!,
      error: 'access_denied',
    });

    expect(response.headers.location).toBe(`${WEB_URL}/enter`);
  });

  it('should report a refused code and a callback with nothing in it', async () => {
    const client = harness.client();
    const { params, cookie } = await press(client);

    const unknown = await callback(client, cookie, { state: params.get('state')!, code: 'no' });
    const empty = await callback(client, cookie, {});

    expect(unknown.headers.location).toContain('authError=INVALID_GOOGLE_TOKEN');
    expect(empty.headers.location).toContain('authError=VALIDATION_ERROR');
  });

  it('should report a broken database without saying anything about it', async () => {
    vi.spyOn(harness.prisma.user, 'findFirst').mockRejectedValueOnce(new Error('boom'));
    const email = gmail();

    const { location } = await signIn({ sub: email, email });

    expect(location).toBe(`${WEB_URL}/?authError=INTERNAL_ERROR`);
  });

  it.each([
    '//evil.example',
    '///evil.example',
    'https://evil.example',
    '/\\evil.example',
    '\\/evil.example',
    'javascript:alert(1)',
    '/\t/evil.example',
    '/\n/evil.example',
    '/..//evil.example',
    '/%2e%2e//evil.example',
    'evil.example',
    '',
  ])('should never redirect to %j', async (returnTo) => {
    const email = gmail();

    const { location } = await signIn(
      { sub: email, email },
      {},
      `?returnTo=${encodeURIComponent(returnTo)}`,
    );

    expect(new URL(location).origin).toBe(WEB_URL);
    expect(new URL(location).pathname.startsWith('//')).toBe(false);
  });

  it('should keep a path of the web application', () => {
    expect(safeReturnPath('/a/b?c=1#d', WEB_URL)).toBe('/a/b?c=1');
    expect(safeReturnPath(undefined, WEB_URL)).toBe('/');
    expect(safeReturnPath('/..//x', WEB_URL)).toBe('/');
  });

  it('should be off when it is not configured', async () => {
    const off = await createHarness({ auth: { google: null } });
    try {
      const response = await off.client().get('/api/v1/auth/google').expect(503);
      expect(response.body).toMatchObject({ error: { code: 'SERVICE_UNAVAILABLE' } });
    } finally {
      await off.close();
    }
  });

  it('should write no code, state, token or email in the logs', async () => {
    harness.logs.length = 0;
    const email = gmail();
    await signIn({ sub: email, email });
    await signIn({ sub: `x-${email}`, email: gmail() }, { forged: true });
    const output = harness.logs.join();

    expect(output).toContain('/api/v1/auth/google/callback');
    expect(output).not.toContain(email);
    expect(output).not.toMatch(/state=|code=|code_verifier|eyJ|not-a-real-secret/);
    // The codes of the fake are long; the made-up `no` of another test is not one.
    for (const exchange of google.exchanges.filter((form) => form.get('code')!.length > 8)) {
      expect(output).not.toContain(exchange.get('code'));
    }
  });
});
