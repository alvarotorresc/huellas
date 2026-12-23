import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { SESSION_PORT } from '../common/ports/session.port.js';
import type { SessionPort } from '../common/ports/session.port.js';
import { SessionService } from './session.service.js';
import { createHarness, uniqueEmail, WEB_URL } from './testing/app.js';
import type { Harness, Session } from './testing/app.js';

interface SessionRow {
  id: string;
  platform: string;
  deviceLabel: string | null;
  originLabel: string | null;
  current: boolean;
}
interface Body<T> {
  data: T;
  error: { code: string };
}
const body = <T = unknown>(response: { body: unknown }) => response.body as Body<T>;
const bearer = { type: 'bearer' } as const;
const HOUR = 60 * 60 * 1000;

describe('sessions', { timeout: 30_000 }, () => {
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

  const me = (token: string) => harness.client().get('/api/v1/me').auth(token, bearer);
  const list = async ({ token }: Session) => {
    const response = await harness.client().get('/api/v1/me/sessions').auth(token, bearer);
    return body<SessionRow[]>(response).data;
  };
  const refresh = (token: string) =>
    harness.client().post('/api/v1/auth/session/refresh').auth(token, bearer);

  /** Signs in as the web does and returns the cookie. */
  const webSession = async () => {
    const email = uniqueEmail();
    await harness.prisma.user.create({ data: { email } });
    const client = harness.client();
    await client.requestCode(email).expect(202);
    const code = await harness.secretFor(email, 'LOGIN_CODE');
    const response = await client
      .verifyCode(email, code, { platform: 'WEB' })
      .set('Origin', WEB_URL);
    const [cookie] = response.headers['set-cookie'] as unknown as string[];
    return { email, cookie: cookie!.split(';')[0]! };
  };

  it.each([
    ['none', undefined],
    ['an unknown one', 'Bearer nothing.0'],
    ['an absurdly long one', `Bearer ${'a'.repeat(500)}`],
    ['another scheme', 'Basic nothing'],
  ])('should answer 401 with %s', async (_name, header) => {
    const call = harness.client().get('/api/v1/me');

    const response = await (header ? call.set('Authorization', header) : call).expect(401);

    expect(body(response).error.code).toBe('UNAUTHORIZED');
  });

  it('should list the open sessions with how to recognise them', async () => {
    const email = uniqueEmail();
    await harness.prisma.user.create({ data: { email } });
    const client = harness.client();
    await client.requestCode(email).expect(202);
    await client
      .verifyCode(email, await harness.secretFor(email, 'LOGIN_CODE'), {
        deviceLabel: 'Pixel',
      })
      .set('User-Agent', 'Mozilla/5.0 (Linux; Android 16) Chrome/140 Mobile Safari/537.36')
      .expect(200);
    const second = await harness.client().signIn(email);

    const sessions = await list(second);

    expect(sessions).toHaveLength(2);
    expect(sessions.filter(({ current }) => current)).toHaveLength(1);
    expect(sessions.find(({ current }) => !current)).toMatchObject({
      platform: 'ANDROID',
      deviceLabel: 'Pixel',
      originLabel: 'Chrome · Android',
    });
    expect(JSON.stringify(sessions)).not.toMatch(/token|hash|\b10(\.\d+){3}/i);
  });

  it('should close one session on the server at once', async () => {
    const first = await harness.client().signIn();
    const second = await harness.client().signIn(first.email);
    const other = (await list(second)).find(({ current }) => !current)!;

    await harness
      .client()
      .delete(`/api/v1/me/sessions/${other.id}`)
      .auth(second.token, bearer)
      .expect(204);

    await me(first.token).expect(401);
    await me(second.token).expect(200);
    const row = await harness.prisma.deviceSession.findUniqueOrThrow({ where: { id: other.id } });
    expect(row).toMatchObject({ status: 'EXPIRED', pushChannel: 'NONE' });
    expect(row.revokedAt).not.toBeNull();
  });

  it('should close all the others and keep the current one', async () => {
    const first = await harness.client().signIn();
    const second = await harness.client().signIn(first.email);

    await harness.client().delete('/api/v1/me/sessions').auth(first.token, bearer).expect(204);

    await me(first.token).expect(200);
    await me(second.token).expect(401);
  });

  it('should not let anybody touch the sessions of somebody else', async () => {
    const victim = await harness.client().signIn();
    const [row] = await list(victim);
    const attacker = await harness.client().signIn();

    for (const id of [row!.id, '00000000-0000-0000-0000-000000000000', 'nonsense']) {
      const response = await harness
        .client()
        .delete(`/api/v1/me/sessions/${id}`)
        .auth(attacker.token, bearer)
        .expect(404);
      expect(body(response).error.code).toBe('NOT_FOUND');
    }
    await harness.client().delete('/api/v1/me/sessions').auth(attacker.token, bearer).expect(204);
    await me(victim.token).expect(200);
  });

  it('should end the session on logout', async () => {
    const { cookie } = await webSession();

    const response = await harness
      .client()
      .post('/api/v1/auth/logout')
      .set('Cookie', cookie)
      .set('Origin', WEB_URL)
      .expect(204);

    expect(String(response.headers['set-cookie'])).toMatch(/__Host-session=;.*1970/);
    await harness.client().get('/api/v1/me').set('Cookie', cookie).expect(401);
  });

  it('should refuse an expired session and one of a deleted account', async () => {
    const expired = await harness.client().signIn();
    await harness.prisma.deviceSession.updateMany({
      where: { userId: expired.userId },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    const deleted = await harness.client().signIn();
    await harness.prisma.user.update({
      where: { id: deleted.userId },
      data: { status: 'DELETED', email: null, deletedAt: new Date() },
    });

    await me(expired.token).expect(401);
    await me(deleted.token).expect(401);
  });

  it('should keep a session alive for 180 days from its last use', async () => {
    const { cookie } = await webSession();
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 100 * 24 * HOUR });

    const used = await harness.client().get('/api/v1/me').set('Cookie', cookie).expect(200);
    // The browser gets the cookie again, so it lives as long as the session.
    expect(String(used.headers['set-cookie'])).toContain('Max-Age=15552000');
    vi.setSystemTime(Date.now() + 179 * 24 * HOUR);
    await harness.client().get('/api/v1/me').set('Cookie', cookie).expect(200);
    vi.setSystemTime(Date.now() + 181 * 24 * HOUR);
    await harness.client().get('/api/v1/me').set('Cookie', cookie).expect(401);
  });

  describe('rotation', () => {
    it('should keep the token for a day and then replace it', async () => {
      const { token } = await harness.client().signIn();
      expect(body(await refresh(token).expect(200)).data).toEqual({});

      vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 25 * HOUR });
      const next = body<{ token: string }>(await refresh(token).expect(200)).data.token;

      expect(next).not.toBe(token);
      await me(next).expect(200);
      vi.setSystemTime(Date.now() + 61_000);
      await me(token).expect(401);
      await refresh(token).expect(401);
    });

    it('should give both of two rotations at once the same token', async () => {
      const { token } = await harness.client().signIn();
      vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 25 * HOUR });

      const responses = await Promise.all([refresh(token), refresh(token)]);

      const tokens = responses
        .map((response) => body<{ token?: string }>(response).data?.token)
        .filter((next) => next !== undefined);
      expect(new Set(tokens).size).toBe(1);
      await me(tokens[0]!).expect(200);
    });

    it('should not let anybody forge the age of a token', async () => {
      const { token } = await harness.client().signIn();

      await refresh(`${token.split('.').slice(0, 2).join('.')}.0`).expect(401);
    });

    it('should send the new token of a browser only in its cookie', async () => {
      const { cookie } = await webSession();
      vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 25 * HOUR });

      const response = await harness
        .client()
        .post('/api/v1/auth/session/refresh')
        .set('Cookie', cookie)
        .set('Origin', WEB_URL)
        .expect(200);

      expect(response.body).toEqual({ data: {} });
      const cookies = response.headers['set-cookie'] as unknown as string[];
      const next = cookies.at(-1)!.split(';')[0]!;
      expect(next).not.toBe(cookie);
      await harness.client().get('/api/v1/me').set('Cookie', next).expect(200);
      vi.setSystemTime(Date.now() + 61_000);
      await harness.client().get('/api/v1/me').set('Cookie', cookie).expect(401);
    });
  });

  describe('a token that was already replaced', () => {
    const tomorrow = () => vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 25 * HOUR });
    const later = () => vi.setSystemTime(Date.now() + 61_000);
    const next = async (token: string) =>
      body<{ token: string }>(await refresh(token).expect(200)).data.token;

    it('should end the session, so that whoever copied it does not stay', async () => {
      const owner = await harness.client().signIn();
      tomorrow();
      // The thief holds a copy of the token and renews it first.
      const thief = await next(owner.token);
      await me(thief).expect(200);
      later();

      await me(owner.token).expect(401);

      await me(thief).expect(401);
    });

    it('should be recognised after many rotations', async () => {
      const owner = await harness.client().signIn();
      tomorrow();
      let thief = await next(owner.token);
      for (let day = 0; day < 3; day++) {
        vi.setSystemTime(Date.now() + 25 * HOUR);
        thief = await next(thief);
      }

      await me(owner.token).expect(401);

      await me(thief).expect(401);
    });

    it('should still serve for a minute, and give the same new token again', async () => {
      const { token } = await harness.client().signIn();
      tomorrow();
      const first = await next(token);

      // The answer was lost, or another request was already on its way.
      await me(token).expect(200);
      expect(await next(token)).toBe(first);
      await me(first).expect(200);
    });

    it('should give no new token to a session closed meanwhile', async () => {
      const { token } = await harness.client().signIn();
      tomorrow();
      const sessions = harness.app.get(SessionService);
      const request = { method: 'GET', headers: { authorization: `Bearer ${token}` } } as never;
      const context = (await sessions.authenticate(request))!;
      await sessions.revoke(context.userId, { id: context.sessionId });

      expect(await sessions.rotate(context)).toBeUndefined();
    });

    it('should not let a stranger end a session by making one up', async () => {
      const { token } = await harness.client().signIn();
      const [, , issuedAt] = token.split('.');
      tomorrow();
      await me(`${'A'.repeat(22)}.${'A'.repeat(43)}.${issuedAt}`).expect(401);
      later();

      await me(token).expect(200);
    });
  });

  describe('writes from another website', () => {
    const write = (cookie: string, origin?: string) => {
      const call = harness.client().patch('/api/v1/me').set('Cookie', cookie);
      return (origin ? call.set('Origin', origin) : call).send({ emailOptIn: false });
    };

    it.each(['https://evil.example', 'null', `${WEB_URL}.evil.example`, undefined])(
      'should refuse a write with the cookie from %s',
      async (origin) => {
        const { cookie, email } = await webSession();

        const response = await write(cookie, origin).expect(403);

        expect(body(response).error.code).toBe('FORBIDDEN');
        const user = await harness.prisma.user.findUniqueOrThrow({ where: { email } });
        expect(user.emailOptIn).toBe(true);
      },
    );

    it('should accept it from the web application, and read without an origin', async () => {
      const { cookie } = await webSession();

      await write(cookie, WEB_URL).expect(200);
      await harness.client().get('/api/v1/me').set('Cookie', cookie).expect(200);
    });

    it.each(['Basic abc', 'Bearer a b', 'bearer'])(
      'should not take "%s" as a reason to skip the origin of a cookie',
      async (authorization) => {
        const { cookie } = await webSession();

        await write(cookie).set('Authorization', authorization).expect(403);
      },
    );

    it('should not let another website sign somebody in', async () => {
      const email = uniqueEmail();
      const client = harness.client();
      await client.requestCode(email).expect(202);
      const code = await harness.secretFor(email, 'LOGIN_CODE');

      await client
        .verifyCode(email, code, { platform: 'WEB' })
        .set('Origin', 'https://evil.example')
        .expect(403);
      // A plain form cannot send JSON, but it can send this.
      await harness
        .client()
        .post('/api/v1/auth/code/verify')
        .set('Origin', 'https://evil.example')
        .type('form')
        .send({
          email,
          code,
          requestId: client.requestId(email),
          platform: 'WEB',
          timeZone: 'Europe/Madrid',
        })
        .expect(403);
      expect(await harness.prisma.user.count({ where: { email } })).toBe(0);
    });

    it('should give the session port the same answer', async () => {
      const { cookie } = await webSession();
      const port = harness.app.get<SessionPort>(SESSION_PORT);
      const session = cookie.split('=')[1]!;
      const asked = (origin: string) =>
        port.authenticate({
          method: 'POST',
          headers: { origin },
          cookies: { '__Host-session': session },
        } as never);

      expect(await asked(WEB_URL)).toMatchObject({ reauthenticatedAt: null });
      expect(await asked('https://evil.example')).toBeNull();
    });

    it('should keep the CORS answer closed to other origins', async () => {
      const response = await request(harness.app.getHttpServer())
        .options('/api/v1/me')
        .set('Origin', 'https://evil.example');

      expect(response.headers['access-control-allow-origin']).toBeUndefined();
    });
  });
});
