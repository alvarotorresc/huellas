import pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createHarness, uniqueEmail } from './testing/app.js';
import type { Harness, Session } from './testing/app.js';

interface Body {
  data: { id: string; email: string; isNewAccount: boolean; me: { id: string } };
  error: { code: string };
}
const body = (response: { body: unknown }) => response.body as Body;
const bearer = { type: 'bearer' } as const;

describe('proving the email again, and changing it', { timeout: 30_000 }, () => {
  let harness: Harness;

  beforeAll(async () => {
    harness = await createHarness();
  });
  afterAll(async () => {
    await harness.close();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const post = (session: Session, path: string, payload: object = {}) =>
    harness.client().post(path).auth(session.token, bearer).send(payload);
  const change = (session: Session, newEmail: string) =>
    post(session, '/api/v1/me/email', { newEmail });
  const confirm = (session: Session, code: string) =>
    post(session, '/api/v1/me/email/confirm', { code });
  const me = (session: Session) => harness.client().get('/api/v1/me').auth(session.token, bearer);

  const signedIn = async () => {
    const client = harness.client();
    const session = await client.signIn();
    await client.reauthenticate(session);
    return session;
  };

  describe('reauthentication', () => {
    it('should be asked for sensitive actions, and last ten minutes', async () => {
      const session = await harness.client().signIn();

      const before = await change(session, uniqueEmail()).expect(401);
      expect(body(before).error.code).toBe('REAUTH_REQUIRED');

      await harness.client().reauthenticate(session);
      await change(session, uniqueEmail()).expect(202);

      vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 10 * 60_000 });
      const later = await change(session, uniqueEmail()).expect(401);
      expect(body(later).error.code).toBe('REAUTH_REQUIRED');
    });

    it('should answer 401 before asking anything of somebody with no session', async () => {
      const response = await harness.client().post('/api/v1/me/email').expect(401);

      expect(body(response).error.code).toBe('UNAUTHORIZED');
    });

    it('should count only for the session that did it', async () => {
      const first = await harness.client().signIn();
      const second = await harness.client().signIn(first.email);

      await harness.client().reauthenticate(first);

      await change(second, uniqueEmail()).expect(401);
    });

    it('should accept only the code asked for by the same account, for this', async () => {
      const mine = await harness.client().signIn();
      const theirs = await harness.client().signIn();
      await post(mine, '/api/v1/auth/reauth/code').expect(202);
      const code = await harness.secretFor(mine.email, 'REAUTH_CODE');

      await post(theirs, '/api/v1/auth/reauth/verify', { code }).expect(400);

      const client = harness.client();
      await client.requestCode(mine.email).expect(202);
      const loginCode = await harness.secretFor(mine.email, 'LOGIN_CODE');
      if (loginCode !== code) {
        // Nor does it open a session.
        await client.verifyCode(mine.email, code).expect(400);
        await post(mine, '/api/v1/auth/reauth/verify', { code: loginCode }).expect(400);
      }
      await post(mine, '/api/v1/auth/reauth/verify', { code }).expect(204);
      await post(mine, '/api/v1/auth/reauth/verify', { code }).expect(400);
    });

    it('should lock after five wrong codes', async () => {
      const session = await harness.client().signIn();
      await post(session, '/api/v1/auth/reauth/code').expect(202);
      const code = await harness.secretFor(session.email, 'REAUTH_CODE');
      const wrong = code === '000000' ? '000001' : '000000';

      for (let i = 0; i < 4; i++) {
        await post(session, '/api/v1/auth/reauth/verify', { code: wrong }).expect(400);
      }
      await post(session, '/api/v1/auth/reauth/verify', { code: wrong }).expect(429);
      await post(session, '/api/v1/auth/reauth/verify', { code }).expect(429);
    });

    it('should not email the same account without end', async () => {
      const session = await harness.client().signIn();
      for (let i = 0; i < 5; i++) await post(session, '/api/v1/auth/reauth/code').expect(202);

      await post(session, '/api/v1/auth/reauth/code').expect(429);
    });

    it('should refuse an account that has no email', async () => {
      const session = await harness.client().signIn();
      await harness.prisma.user.update({ where: { id: session.userId }, data: { email: null } });

      await post(session, '/api/v1/auth/reauth/code').expect(409);
    });
  });

  describe('changing the email', () => {
    const codeFor = (email: string) => harness.secretFor(email, 'EMAIL_CHANGE_CODE');

    it('should answer the same for a free and a taken address', async () => {
      const taken = (await harness.client().signIn()).email;
      const session = await signedIn();

      const [busy, free] = await Promise.all([
        change(session, taken),
        change(await signedIn(), uniqueEmail()),
      ]);

      expect([busy.status, busy.text]).toEqual([free.status, free.text]);
      expect(busy.status).toBe(202);
    });

    it('should ration the codes sent to one address, whoever asks', async () => {
      const target = uniqueEmail();
      for (let i = 0; i < 5; i++) await change(await signedIn(), target).expect(202);
      const last = await signedIn();
      const sent = harness.outbox.length;

      // Answered alike, and not sent.
      await change(last, target).expect(202);
      expect(harness.outbox).toHaveLength(sent);
    });

    it('should send the code to the new address and change nothing yet', async () => {
      const session = await signedIn();
      const next = uniqueEmail();

      await change(session, next.toUpperCase()).expect(202);

      const challenge = await harness.prisma.authChallenge.findFirstOrThrow({
        where: { userId: session.userId, kind: 'EMAIL_CHANGE_CODE' },
      });
      expect(challenge).toMatchObject({ email: next, newEmail: next });
      expect(harness.outbox.at(-1)?.entity.id).toBe(challenge.id);
      expect(body(await me(session)).data.email).toBe(session.email);
    });

    it('should move the account and drop every other way into it', async () => {
      const other = await harness.client().signIn();
      const client = harness.client();
      const session = await client.signIn(other.email);
      await client.reauthenticate(session);
      await harness.prisma.user.update({
        where: { id: session.userId },
        data: { googleSubject: `google-${session.userId}` },
      });
      await harness.client().post('/api/v1/auth/link').send({ email: other.email }).expect(202);
      const link = await harness.secretFor(other.email, 'LOGIN_LINK');
      const stranger = harness.client();
      await stranger.requestCode(other.email).expect(202);
      const code = await harness.secretFor(other.email, 'LOGIN_CODE');
      const next = uniqueEmail();

      await change(session, next).expect(202);
      const response = await confirm(session, await codeFor(next)).expect(200);

      expect(body(response).data.email).toBe(next);
      expect(harness.notices.at(-1)).toBe(other.email);
      await me(session).expect(200);
      await me(other).expect(401);
      await stranger.verifyCode(other.email, code).expect(400);
      await harness
        .client()
        .post('/api/v1/auth/link/exchange')
        .send({ token: link, platform: 'ANDROID', timeZone: 'Europe/Madrid' })
        .expect(400);
      const user = await harness.prisma.user.findUniqueOrThrow({ where: { id: session.userId } });
      expect(user.googleSubject).toBeNull();

      // The new address opens the same account; the old one, another.
      expect((await harness.client().signIn(next)).userId).toBe(session.userId);
      expect((await harness.client().signIn(other.email)).userId).not.toBe(session.userId);
    });

    it('should not open a session for an address the account is leaving', async () => {
      const email = uniqueEmail();
      const session = await harness.client().signIn(email);
      const client = harness.client();
      await client.requestCode(email).expect(202);
      const code = await harness.secretFor(email, 'LOGIN_CODE');
      const change = new pg.Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
      await change.connect();
      try {
        // The change holds the row while somebody signs in with the old address.
        await change.query('BEGIN');
        await change.query('UPDATE users SET email = $1 WHERE id = $2', [
          uniqueEmail(),
          session.userId,
        ]);
        const attempt = client.verifyCode(email, code).then((response) => response.status);
        // Committing before the attempt reaches the row would test nothing.
        await vi.waitFor(
          async () => {
            // Within a transaction the view is frozen at the first look.
            await change.query('SELECT pg_stat_clear_snapshot()');
            // Only who waits for this connection: another run may share the server.
            const { rows } = await change.query(
              'SELECT 1 FROM pg_stat_activity WHERE pg_backend_pid() = ANY(pg_blocking_pids(pid))',
            );
            expect(rows).toHaveLength(1);
          },
          { timeout: 15_000 },
        );
        await change.query('COMMIT');

        expect(await attempt).toBe(409);
      } finally {
        await change.end();
      }
      expect(await harness.prisma.deviceSession.count({ where: { userId: session.userId } })).toBe(
        1,
      );
    });

    it('should say the address is taken only to whoever can read it', async () => {
      const taken = (await harness.client().signIn()).email;
      const session = await signedIn();
      await change(session, taken).expect(202);

      const response = await confirm(session, await codeFor(taken)).expect(409);

      expect(body(response).error.code).toBe('EMAIL_UNAVAILABLE');
      expect(body(await me(session)).data.email).toBe(session.email);
    });

    it('should accept only the latest code of the same account', async () => {
      const session = await signedIn();
      const intruder = await signedIn();
      const next = uniqueEmail();
      await change(session, next).expect(202);
      const code = await codeFor(next);

      await confirm(intruder, code).expect(400);
      const other = uniqueEmail();
      await change(session, other).expect(202);
      const latest = await codeFor(other);
      if (latest !== code) await confirm(session, code).expect(400);
      await confirm(session, latest).expect(200);
      await confirm(session, latest).expect(400);
    });

    it('should do nothing when the address does not change', async () => {
      const session = await signedIn();
      const told = harness.notices.length;
      await change(session, session.email).expect(202);

      await confirm(session, await codeFor(session.email)).expect(200);

      expect(harness.notices).toHaveLength(told);
      await me(session).expect(200);
    });

    it('should give an address to an account that had none', async () => {
      const session = await signedIn();
      await harness.prisma.user.update({ where: { id: session.userId }, data: { email: null } });
      const told = harness.notices.length;
      const next = uniqueEmail();
      await change(session, next).expect(202);

      const response = await confirm(session, await codeFor(next)).expect(200);

      expect(body(response).data.email).toBe(next);
      expect(harness.notices).toHaveLength(told);
    });

    it('should ask for a recent proof to confirm too', async () => {
      const session = await signedIn();
      const next = uniqueEmail();
      await change(session, next).expect(202);
      const code = await codeFor(next);
      vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 10 * 60_000 });

      await confirm(session, code).expect(401);
    });
  });
});
