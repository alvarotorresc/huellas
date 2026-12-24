import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import pg from 'pg';
import { createHarness, uniqueEmail } from './testing/app.js';
import type { Client, Harness } from './testing/app.js';

interface Body {
  data: {
    token?: string;
    requestId: string;
    isNewAccount: boolean;
    me: { id: string; email: string };
  };
  error: { code: string };
}
const body = (response: { body: unknown }) => response.body as Body;

describe('sign in with a code or a link', { timeout: 30_000 }, () => {
  let harness: Harness;

  beforeAll(async () => {
    harness = await createHarness();
  });
  afterAll(async () => {
    await harness.close();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('asking for a code', () => {
    it('should queue the email without storing or sending the code', async () => {
      const email = uniqueEmail();

      const response = await harness.client().requestCode(`  ${email.toUpperCase()} `).expect(202);

      const challenge = await harness.prisma.authChallenge.findFirstOrThrow({ where: { email } });
      const code = await harness.secretFor(email, 'LOGIN_CODE');
      expect(code).toMatch(/^\d{6}$/);
      expect(response.body).toEqual({ data: { requestId: challenge.id } });
      expect(challenge.secretHash).not.toContain(code);
      expect(challenge.userId).toBeNull();
      const minutes = (challenge.expiresAt.getTime() - Date.now()) / 60_000;
      expect(minutes).toBeGreaterThan(9);
      expect(minutes).toBeLessThanOrEqual(10);
      expect(harness.outbox.at(-1)).toEqual({
        key: 'LOGIN_CODE',
        recipient: null,
        entity: { type: 'AUTH_CHALLENGE', id: challenge.id },
        occurrence: challenge.id,
      });
    });

    it('should answer the same whether or not the email has an account', async () => {
      const known = uniqueEmail();
      await harness.client().signIn(known);

      for (const path of ['/api/v1/auth/code', '/api/v1/auth/link']) {
        const ask = async (email: string) => {
          const response = await harness.client().post(path).send({ email }).expect(202);
          return {
            text: response.text.replace(/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/, 'id'),
            headers: Object.keys(response.headers).sort(),
          };
        };

        expect(await ask(known)).toEqual(await ask(uniqueEmail()));
      }
    });

    it('should not even read the accounts, so its time says nothing', async () => {
      const lock = new pg.Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
      await lock.connect();
      try {
        await lock.query('BEGIN');
        await lock.query('LOCK TABLE users IN ACCESS EXCLUSIVE MODE');

        // Any query on the accounts would wait for the lock and time out.
        await harness.client().requestCode(uniqueEmail()).timeout(10_000).expect(202);
        await harness
          .client()
          .post('/api/v1/auth/link')
          .send({ email: uniqueEmail() })
          .timeout(10_000)
          .expect(202);
      } finally {
        await lock.query('ROLLBACK');
        await lock.end();
      }
    });

    it('should take a similar time for a known and an unknown email', async () => {
      const known = Array.from({ length: 12 }, uniqueEmail);
      await harness.prisma.user.createMany({ data: known.map((email) => ({ email })) });
      const time = async (email: string) => {
        const start = performance.now();
        await harness.client().requestCode(email).expect(202);
        return performance.now() - start;
      };
      const taken: number[] = [];
      const free: number[] = [];
      for (const email of known) {
        taken.push(await time(email));
        free.push(await time(uniqueEmail()));
      }
      const median = (values: number[]) => values.sort((a, b) => a - b)[values.length >> 1]!;

      // Loose on purpose: the test above is what proves there is nothing to measure.
      const usual = median(free);
      expect(Math.abs(median(taken) - usual)).toBeLessThan(Math.max(25, usual / 2));
    });

    it.each([
      [{}],
      [{ email: 'not-an-email' }],
      [{ email: 'a@example.test', extra: true }],
      [{ email: ['a@example.test'] }],
    ])('should refuse %j', async (input) => {
      const response = await harness.client().post('/api/v1/auth/code').send(input).expect(400);

      expect(body(response).error.code).toBe('VALIDATION_ERROR');
    });

    it('should allow five codes an hour per email and origin, telling when to retry', async () => {
      const email = uniqueEmail();
      const client = harness.client();
      for (let i = 0; i < 5; i++) {
        const captcha = i < 2 ? undefined : await client.solveCaptcha();
        await client.requestCode(email, { captcha }).expect(202);
      }

      // In any casing.
      const captcha = await client.solveCaptcha();
      const response = await client.requestCode(email.toUpperCase(), { captcha }).expect(429);
      // Another origin is not held back.
      await harness.client().requestCode(email).expect(202);

      expect(body(response).error.code).toBe('TOO_MANY_REQUESTS');
      expect(Number(response.headers['retry-after'])).toBeGreaterThan(3500);
    });

    it('should allow ten codes an hour per origin', async () => {
      const client = harness.client();
      const ask = async (path: string) =>
        client.post(path).send({ email: uniqueEmail(), captcha: await client.solveCaptcha() });
      for (let i = 0; i < 10; i++) expect((await ask('/api/v1/auth/code')).status).toBe(202);

      expect((await ask('/api/v1/auth/code')).status).toBe(429);
      expect((await ask('/api/v1/auth/link')).status).toBe(429);
    });
  });

  describe('typing the code', () => {
    let client: Client;
    beforeEach(() => {
      client = harness.client();
    });
    const ask = async (email: string, asking = client) => {
      await asking.requestCode(email).expect(202);
      return harness.secretFor(email, 'LOGIN_CODE');
    };
    const wrong = (code: string) => (code === '000000' ? '000001' : '000000');

    it('should create the account the first time and reuse it afterwards', async () => {
      const email = uniqueEmail();

      const first = await client.verifyCode(email, await ask(email)).expect(200);
      const other = harness.client();
      const second = await other.verifyCode(email, await ask(email, other)).expect(200);

      expect(body(first).data.isNewAccount).toBe(true);
      expect(body(second).data.isNewAccount).toBe(false);
      expect(body(second).data.me.id).toBe(body(first).data.me.id);
      expect(body(first).data.me.email).toBe(email);
      expect(first.headers['cache-control']).toBe('no-store');
      const user = await harness.prisma.user.findUniqueOrThrow({ where: { email } });
      expect(user.emailVerifiedAt).not.toBeNull();
    });

    it('should give an app its token and the web a cookie its scripts cannot read', async () => {
      const email = uniqueEmail();

      const app = await client.verifyCode(email, await ask(email)).expect(200);
      const browser = harness.client();
      const web = await browser
        .verifyCode(email, await ask(email, browser), { platform: 'WEB' })
        .set('Origin', 'http://localhost:3100')
        .expect(200);

      expect(body(app).data.token).toBeTruthy();
      expect(app.headers['set-cookie']).toBeUndefined();
      expect(body(web).data.token).toBeUndefined();
      const [cookie] = web.headers['set-cookie'] as unknown as string[];
      expect(cookie).toMatch(/^__Host-session=/);
      for (const flag of ['HttpOnly', 'Secure', 'SameSite=Lax', 'Path=/', 'Max-Age=15552000']) {
        expect(cookie).toContain(flag);
      }
    });

    it.each([{ timeZone: 'Mars/Olympus' }, { platform: 'IOS' }, { deviceLabel: ' ' }])(
      'should refuse to sign in a device that says %j',
      async (device) => {
        const email = uniqueEmail();
        const code = await ask(email);

        const response = await client.verifyCode(email, code, device).expect(400);

        expect(body(response).error.code).toBe('VALIDATION_ERROR');
      },
    );

    it('should accept a code only once', async () => {
      const email = uniqueEmail();
      const code = await ask(email);
      await client.verifyCode(email, code).expect(200);

      const again = await client.verifyCode(email, code).expect(400);

      expect(body(again).error.code).toBe('INVALID_CODE');
    });

    it('should open one session when the same code arrives many times at once', async () => {
      const email = uniqueEmail();
      const code = await ask(email);

      const responses = await Promise.all(
        Array.from({ length: 4 }, () => client.verifyCode(email, code)),
      );

      expect(responses.filter(({ status }) => status === 200)).toHaveLength(1);
      expect(await harness.prisma.deviceSession.count({ where: { user: { email } } })).toBe(1);
    });

    it('should repeat the live code when another one is asked for', async () => {
      const email = uniqueEmail();
      const old = await ask(email);

      expect(await ask(email)).toBe(old);
    });

    it('should give one code to two requests at once', async () => {
      const email = uniqueEmail();

      await Promise.all([harness.client().requestCode(email), harness.client().requestCode(email)]);

      const live = await harness.prisma.authChallenge.findMany({
        where: { email, consumedAt: null },
      });
      expect(live).toHaveLength(2);
      expect(new Set(live.map(({ codeSeed }) => codeSeed)).size).toBe(1);
    });

    it('should make a new code once the live one is an hour old, or gone', async () => {
      const email = uniqueEmail();
      const seeds = async () => {
        await harness.client().requestCode(email).expect(202);
        const latest = await harness.prisma.authChallenge.findFirstOrThrow({
          where: { email },
          orderBy: { createdAt: 'desc' },
        });
        return latest.codeSeed;
      };
      const minute = 60_000;
      vi.useFakeTimers({ toFake: ['Date'], now: Date.now() });
      const first = await seeds();
      for (let i = 0; i < 6; i++) {
        vi.setSystemTime(Date.now() + 9 * minute);
        expect(await seeds()).toBe(first);
      }
      vi.setSystemTime(Date.now() + 9 * minute);
      const second = await seeds();
      expect(second).not.toBe(first);
      vi.setSystemTime(Date.now() + 11 * minute);
      expect(await seeds()).not.toBe(second);
    });

    it('should refuse an expired code', async () => {
      const email = uniqueEmail();
      const code = await ask(email);
      vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 10 * 60_000 + 1000 });

      await client.verifyCode(email, code).expect(400);
    });

    it('should not accept the code of another email', async () => {
      const [mine, theirs] = [uniqueEmail(), uniqueEmail()];
      const code = await ask(mine);
      const other = await ask(theirs);

      if (code !== other) await client.verifyCode(theirs, code).expect(400);
    });

    it('should answer alike when there is no code to guess', async () => {
      const email = uniqueEmail();
      await ask(email);

      const [asked, never] = await Promise.all(
        [email, uniqueEmail()].map((to) => harness.client().verifyCode(to, '000000')),
      );

      expect(asked!.status).toBe(never!.status);
      if (asked!.status === 400) expect(asked!.text).toBe(never!.text);
    });

    it('should lock the email and the origin after five wrong codes', async () => {
      const email = uniqueEmail();
      const code = await ask(email);

      for (let i = 0; i < 4; i++) {
        const response = await client.verifyCode(email, wrong(code)).expect(400);
        expect(body(response).error.code).toBe('INVALID_CODE');
      }
      const fifth = await client.verifyCode(email, wrong(code)).expect(429);
      expect(body(fifth).error.code).toBe('TOO_MANY_ATTEMPTS');
      expect(fifth.headers['retry-after']).toBe('900');

      // Not even the right one, nor with a new request, from here.
      await client.verifyCode(email, code).expect(429);
      await client.verifyCode(email, await ask(email)).expect(429);
      // Another email from the same origin is not dragged along.
      await client.verifyCode(uniqueEmail(), '123456').expect(400);
      // The link is another door.
      await harness.client().post('/api/v1/auth/link').send({ email }).expect(202);
      await client
        .post('/api/v1/auth/link/exchange')
        .send({
          token: await harness.secretFor(email, 'LOGIN_LINK'),
          platform: 'ANDROID',
          timeZone: 'Europe/Madrid',
        })
        .expect(200);
    });

    it('should lock an origin after twenty wrong codes, whoever they are for', async () => {
      for (let i = 0; i < 19; i++) {
        const email = uniqueEmail();
        await ask(email, harness.client());
        await client.verifyCode(email, '000000').expect(400);
      }
      await client.verifyCode(uniqueEmail(), '000000').expect(429);

      const email = uniqueEmail();
      const code = await ask(email, harness.client());
      await client.verifyCode(email, code).expect(429);
    });

    it('should lift the lock after a quarter of an hour', async () => {
      const email = uniqueEmail();
      const code = await ask(email);
      for (let i = 0; i < 5; i++) await client.verifyCode(email, wrong(code));

      vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 15 * 60_000 + 1000 });

      await client.verifyCode(email, await ask(email)).expect(200);
    });

    it('should look at no more than five guesses, however many arrive at once', async () => {
      const email = uniqueEmail();
      const code = await ask(email);
      const guesses = Array.from({ length: 30 }, (_, i) =>
        String((Number(code) + i + 1) % 1_000_000).padStart(6, '0'),
      );

      const responses = await Promise.all(guesses.map((guess) => client.verifyCode(email, guess)));

      const compared = responses.filter(({ status }) => status === 400);
      expect(compared.length).toBeLessThanOrEqual(5);
      expect(responses.every(({ status }) => status === 400 || status === 429)).toBe(true);
      const challenge = await harness.prisma.authChallenge.findFirstOrThrow({ where: { email } });
      expect(challenge.attempts).toBeLessThanOrEqual(5);
    });

    it('should not count a right code against the origin', async () => {
      for (let i = 0; i < 25; i++) {
        const email = uniqueEmail();
        // Accounts that exist: making them is limited by origin, which is not the point.
        await harness.prisma.user.create({ data: { email } });
        const asked = await harness.client().requestCode(email).expect(202);
        const code = await harness.secretFor(email, 'LOGIN_CODE');
        await client.verifyCode(email, code, { requestId: body(asked).data.requestId }).expect(200);
      }
    });

    it('should refuse the attempts of a code even if the lock is shorter than its life', async () => {
      const short = await createHarness({ auth: { lockSeconds: 1, attempts: 2 } });
      try {
        const email = uniqueEmail();
        const asking = short.client();
        await asking.requestCode(email).expect(202);
        const code = await short.secretFor(email, 'LOGIN_CODE');
        for (let i = 0; i < 2; i++) await asking.verifyCode(email, wrong(code));
        vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 2000 });

        await asking.verifyCode(email, code).expect(400);
      } finally {
        await short.close();
      }
    });
  });

  describe('following the link', () => {
    const ask = async (email: string) => {
      await harness.client().post('/api/v1/auth/link').send({ email }).expect(202);
      return harness.secretFor(email, 'LOGIN_LINK');
    };
    const exchange = (token: string) =>
      harness
        .client()
        .post('/api/v1/auth/link/exchange')
        .send({ token, platform: 'ANDROID', timeZone: 'Europe/Madrid' });

    it('should sign in once, for two hours', async () => {
      const email = uniqueEmail();
      const token = await ask(email);
      expect(harness.outbox.at(-1)?.key).toBe('LOGIN_LINK');

      expect(body(await exchange(token).expect(200)).data.isNewAccount).toBe(true);
      expect(body(await exchange(token).expect(400)).error.code).toBe('LINK_EXPIRED');

      const late = await ask(email);
      vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 120 * 60_000 + 1000 });
      await exchange(late).expect(400);
    });

    it('should say whose a link is without using it', async () => {
      const email = uniqueEmail();
      const token = await ask(email);
      const view = () => harness.client().post('/api/v1/auth/link/view').send({ token });

      expect(body(await view().expect(200)).data).toEqual({ email });
      await view().expect(200);
      await exchange(token).expect(200);

      expect(body(await view().expect(400)).error.code).toBe('LINK_EXPIRED');
      const forged = `${token.split('.')[0]}.forged`;
      await harness.client().post('/api/v1/auth/link/view').send({ token: forged }).expect(400);
    });

    it('should open one session when followed twice at once', async () => {
      const token = await ask(uniqueEmail());

      const statuses = (await Promise.all([exchange(token), exchange(token)])).map(
        ({ status }) => status,
      );

      expect(statuses.sort()).toEqual([200, 400]);
    });

    it('should keep an earlier link when a stranger asks for another', async () => {
      const email = uniqueEmail();
      const mine = await ask(email);
      await ask(email);

      await exchange(mine).expect(200);
    });

    it('should refuse anything that is not a token as sent', async () => {
      const email = uniqueEmail();
      const old = await ask(email);
      const token = await ask(email);
      const [id, mac] = token.split('.') as [string, string];

      for (const forged of [
        id,
        `${id}.${'A'.repeat(43)}`,
        `${old.split('.')[0]}.${mac}`,
        `00000000-0000-0000-0000-000000000000.${mac}`,
        // Shaped like an identifier without being one.
        `${'-'.repeat(36)}.${mac}`,
        `${id}.`,
        `.${mac}`,
        '',
      ]) {
        expect(body(await exchange(forged).expect(400)).error.code).toBe('LINK_EXPIRED');
      }
    });

    it('should not take a code as a link, nor keep one after the other was used', async () => {
      const email = uniqueEmail();
      const client = harness.client();
      await client.requestCode(email).expect(202);
      const code = await harness.secretFor(email, 'LOGIN_CODE');
      const token = await ask(email);
      await exchange(code).expect(400);

      await exchange(token).expect(200);
      await client.verifyCode(email, code).expect(400);

      const unused = await ask(email);
      await client.requestCode(email).expect(202);
      await client.verifyCode(email, await harness.secretFor(email, 'LOGIN_CODE')).expect(200);
      await exchange(unused).expect(400);
    });
  });

  describe('new accounts', () => {
    const signUp = async (client: Client, captcha?: string) => {
      const email = uniqueEmail();
      await client.requestCode(email, captcha ? { captcha } : {}).expect(202);
      return client.verifyCode(email, await harness.secretFor(email, 'LOGIN_CODE'));
    };
    it('should ask for a captcha from the second one of an origin, and stop at three', async () => {
      const client = harness.client();
      const existing = uniqueEmail();
      await harness.prisma.user.create({ data: { email: existing } });
      expect((await signUp(client)).status).toBe(200);

      // Asked because of the origin, whether the email has an account or not.
      for (const email of [existing, uniqueEmail()]) {
        const refused = await client.requestCode(email).expect(400);
        expect(body(refused).error.code).toBe('CAPTCHA_REQUIRED');
      }
      expect((await signUp(client, await client.solveCaptcha())).status).toBe(200);
      expect((await signUp(client, await client.solveCaptcha())).status).toBe(200);
      const fourth = await signUp(client, await client.solveCaptcha());
      expect(fourth.status).toBe(429);

      // Whoever has an account still gets in.
      await client.requestCode(existing, { captcha: await client.solveCaptcha() }).expect(202);
      await client
        .verifyCode(existing, await harness.secretFor(existing, 'LOGIN_CODE'))
        .expect(200);
    });

    it('should say that sign-ups are paused only to whoever proved a new email', async () => {
      vi.spyOn(harness.prisma.systemFlag, 'findUnique').mockResolvedValue({
        key: 'signups.paused',
        value: true,
        updatedAt: new Date(),
      });
      const email = uniqueEmail();

      // Asking for the code looks the same as ever.
      const client = harness.client();
      await client.requestCode(email).expect(202);
      const response = await client
        .verifyCode(email, await harness.secretFor(email, 'LOGIN_CODE'))
        .expect(403);

      expect(body(response).error.code).toBe('SIGNUPS_PAUSED');
      expect(await harness.prisma.user.count({ where: { email } })).toBe(0);
      await harness.client().signIn();
    });

    it('should make one account from a code and a link proven at once', async () => {
      const email = uniqueEmail();
      const client = harness.client();
      await client.requestCode(email).expect(202);
      await harness.client().post('/api/v1/auth/link').send({ email }).expect(202);
      const code = await harness.secretFor(email, 'LOGIN_CODE');
      const token = await harness.secretFor(email, 'LOGIN_LINK');

      const responses = await Promise.all([
        client.verifyCode(email, code),
        harness
          .client()
          .post('/api/v1/auth/link/exchange')
          .send({ token, platform: 'ANDROID', timeZone: 'Europe/Madrid' }),
      ]);

      expect(responses.some(({ status }) => status === 200)).toBe(true);
      expect(responses.every(({ status }) => status < 500)).toBe(true);
      expect(await harness.prisma.user.count({ where: { email } })).toBe(1);
    });
  });
});
