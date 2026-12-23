// What somebody who knows an email address can, and cannot, do to its owner.
import { randomInt } from 'node:crypto';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { NotificationRequest } from '../common/ports/notification.port.js';
import type { AuthChallengeKind } from '../generated/prisma/client.js';
import { CHALLENGE_SECRETS } from './challenge-secrets.js';
import type { ChallengeSecrets } from './challenge-secrets.js';
import { createHarness, uniqueEmail, WEB_URL } from './testing/app.js';
import type { AccountHarness, Client, Session } from './testing/app.js';

interface Body {
  data: { requestId: string; token?: string; deviceKey?: string };
  error: { code: string };
}
const body = (response: { body: unknown }) => response.body as Body;
const bearer = { type: 'bearer' } as const;
const MINUTE = 60_000;
const ANDROID = { platform: 'ANDROID', timeZone: 'Europe/Madrid' };
const KNOWN = 'X-Known-Device';

const freeze = (at = Date.now()) => vi.useFakeTimers({ toFake: ['Date'], now: at });
const advance = (ms: number) => vi.setSystemTime(Date.now() + ms);
const wrong = (code: string) => (code === '000000' ? '000001' : '000000');

describe('somebody else and the address of a person', { timeout: 120_000 }, () => {
  let harness: AccountHarness;

  beforeAll(async () => {
    harness = await createHarness();
  });
  afterAll(async () => {
    await harness.close();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  /** The messages queued for one address, newest last. */
  const mailed = async (email: string, kind: AuthChallengeKind) => {
    const ids = new Set(
      (
        await harness.prisma.authChallenge.findMany({
          where: { email, kind },
          select: { id: true },
        })
      ).map(({ id }) => id),
    );
    return harness.outbox.filter((message: NotificationRequest) => ids.has(message.entity.id));
  };
  /** The code printed in the latest email that did leave. */
  const codeInInbox = async (email: string) => {
    const last = (await mailed(email, 'LOGIN_CODE')).at(-1)!;
    const challenge = await harness.prisma.authChallenge.findUniqueOrThrow({
      where: { id: last.entity.id },
    });
    return harness.app.get<ChallengeSecrets>(CHALLENGE_SECRETS).secretFor(challenge);
  };
  /** The link printed next to the code, in the same email. */
  const linkInInbox = async (email: string) => {
    const last = (await mailed(email, 'LOGIN_CODE')).at(-1)!;
    return harness.app
      .get<ChallengeSecrets>(CHALLENGE_SECRETS)
      .secretFor({ id: last.entity.id, kind: 'LOGIN_LINK' });
  };
  const exchange = (client: Client, token: string) =>
    client.post('/api/v1/auth/link/exchange').send({ token, ...ANDROID });
  /** Guesses that were really compared with a code. */
  const compared = async (email: string) => {
    const { _sum } = await harness.prisma.authChallenge.aggregate({
      where: { email },
      _sum: { attempts: true },
    });
    return _sum.attempts ?? 0;
  };
  /** A stranger guessing from a new address each time, five codes per request. */
  const guess = async (email: string, rounds: number) => {
    for (let round = 0; round < rounds; round++) {
      const stranger = harness.client();
      await stranger.requestCode(email);
      const code = await harness.secretFor(email, 'LOGIN_CODE');
      for (let i = 0; i < 5; i++) await stranger.verifyCode(email, wrong(code));
    }
  };
  const change = (session: Session, client: Client, newEmail: string) =>
    client.post('/api/v1/me/email').auth(session.token, bearer).send({ newEmail });

  it('should not let another account spend the codes of an address in silence', async () => {
    const victim = (await harness.client().signIn()).email;
    const attacker = await harness.client().signIn();
    await harness.client().reauthenticate(attacker);
    const origin = harness.client();

    // The attacker uses up what one account may send (proving the email took one).
    for (let i = 0; i < 4; i++) await change(attacker, origin, uniqueEmail()).expect(202);
    for (let i = 0; i < 5; i++) await change(attacker, origin, victim).expect(429);

    for (let i = 0; i < 4; i++) await harness.client().requestCode(victim).expect(202);
    expect(await mailed(victim, 'LOGIN_CODE')).toHaveLength(5);
  });

  it('should keep asking to sign in open after a change of email floods an address', async () => {
    const target = uniqueEmail();
    for (let i = 0; i < 7; i++) {
      const account = await harness.client().signIn();
      await harness.client().reauthenticate(account);
      // Five an hour reach the inbox. The rest are answered alike and not sent.
      await change(account, harness.client(), target).expect(202);
    }

    expect(await mailed(target, 'EMAIL_CHANGE_CODE')).toHaveLength(5);
    await harness.client().requestCode(target).expect(202);
    expect(await mailed(target, 'LOGIN_CODE')).toHaveLength(1);
  });

  it('should let the owner ask for a code and a link after a stranger asked for many', async () => {
    const victim = (await harness.client().signIn()).email;
    const stranger = harness.client();
    for (let i = 0; i < 2; i++) await stranger.requestCode(victim).expect(202);
    for (let i = 0; i < 3; i++) {
      await stranger.requestCode(victim, { captcha: await stranger.solveCaptcha() }).expect(202);
    }

    const owner = harness.client();
    await owner.requestCode(victim).expect(202);
    await owner.post('/api/v1/auth/link').send({ email: victim }).expect(202);
  });

  it('should keep the code of the owner working after a stranger fails five times', async () => {
    const owner = harness.client();
    const victim = uniqueEmail();
    await owner.requestCode(victim).expect(202);
    const code = await harness.secretFor(victim, 'LOGIN_CODE');
    const stranger = harness.client();
    for (let i = 0; i < 5; i++) await stranger.verifyCode(victim, wrong(code));

    await owner.verifyCode(victim, code).expect(200);
  });

  it('should keep the code of the owner working when a stranger asks for another', async () => {
    const owner = harness.client();
    const victim = uniqueEmail();
    await owner.requestCode(victim).expect(202);
    const code = await harness.secretFor(victim, 'LOGIN_CODE');
    await harness.client().requestCode(victim).expect(202);

    // Whichever of the two emails the owner reads, it says the same.
    expect(await codeInInbox(victim)).toBe(code);
    await owner.verifyCode(victim, code).expect(200);
  });

  it('should count the attempts on the request that asked for the code', async () => {
    const victim = uniqueEmail();
    const owner = harness.client();
    const first = await harness.client().requestCode(victim).expect(202);
    await owner.requestCode(victim).expect(202);
    const code = await harness.secretFor(victim, 'LOGIN_CODE');
    const { requestId } = body(first).data;
    for (let i = 0; i < 5; i++) {
      await harness.client().verifyCode(victim, wrong(code), { requestId });
    }

    // That request is spent, from anywhere. The others are not.
    await harness.client().verifyCode(victim, code, { requestId }).expect(400);
    await owner.verifyCode(victim, code).expect(200);
  });

  it('should not take the request of one address for another', async () => {
    const stranger = harness.client();
    const [mine, theirs] = [uniqueEmail(), uniqueEmail()];
    const own = await stranger.requestCode(mine).expect(202);
    await harness.client().requestCode(theirs).expect(202);
    const code = await harness.secretFor(theirs, 'LOGIN_CODE');

    await stranger.verifyCode(theirs, code, { requestId: body(own).data.requestId }).expect(400);
    await harness
      .client()
      .post('/api/v1/auth/code/verify')
      .send({ email: theirs, code })
      .expect(400);
  });

  it('should let the owner in with a code from the inbox when a flood stops the emails', async () => {
    const victim = (await harness.client().signIn()).email;
    const before = (await mailed(victim, 'LOGIN_CODE')).length;
    for (let i = 0; i < 30; i++) await harness.client().requestCode(victim).expect(202);
    // Ten an hour and, past that, one an hour.
    expect((await mailed(victim, 'LOGIN_CODE')).length - before).toBe(10);

    const owner = harness.client();
    const sent = harness.outbox.length;
    await owner.requestCode(victim).expect(202);
    expect(harness.outbox).toHaveLength(sent);

    await owner.verifyCode(victim, await codeInInbox(victim)).expect(200);
  });

  it('should keep the code in the inbox good while the emails are held back', async () => {
    freeze();
    const victim = (await harness.client().signIn()).email;
    for (let hour = 0; hour < 5; hour++) {
      for (let i = 0; i < 12; i++) await harness.client().requestCode(victim);
      advance(61 * MINUTE);
    }
    // Twenty in the day, the sign-in above included, and then about one an hour.
    const sent = (await mailed(victim, 'LOGIN_CODE')).length;
    expect(sent).toBeGreaterThanOrEqual(20);
    expect(sent).toBeLessThanOrEqual(25);
    for (let i = 0; i < 3; i++) await harness.client().requestCode(victim);
    advance(30 * MINUTE);

    // Every code the emails carried has expired, and nothing is left to send.
    const owner = harness.client();
    const before = harness.outbox.length;
    await owner.requestCode(victim).expect(202);
    expect(harness.outbox).toHaveLength(before);

    await owner.verifyCode(victim, await codeInInbox(victim)).expect(200);
  });

  it('should answer as ever when nothing in a full inbox is good any more', async () => {
    const victim = uniqueEmail();
    for (let i = 0; i < 20; i++) await harness.client().requestCode(victim);
    // Signing in spends every code and link sent so far.
    await exchange(harness.client(), await linkInInbox(victim)).expect(200);
    const sent = harness.outbox.length;

    const owner = harness.client();
    await owner.requestCode(victim).expect(202);

    expect(harness.outbox).toHaveLength(sent);
    await owner.verifyCode(victim, await harness.secretFor(victim, 'LOGIN_CODE')).expect(200);
  });

  it('should compare no more than twenty guesses a day from unknown devices', async () => {
    freeze();
    const victim = uniqueEmail();
    for (let hour = 0; hour < 24; hour++) {
      await guess(victim, 2);
      advance(59 * MINUTE);
    }

    expect(await compared(victim)).toBe(20);
  });

  it('should write to the owner with a link after ten wrong guesses, once a day', async () => {
    const victim = uniqueEmail();
    await guess(victim, 3);

    expect(await mailed(victim, 'LOGIN_LINK')).toHaveLength(1);
  });

  it('should not count a right code or a request with nothing to guess', async () => {
    const victim = uniqueEmail();
    for (let i = 0; i < 8; i++) {
      await harness.client().verifyCode(victim, '000000').expect(400);
    }
    await guess(victim, 3);
    const owner = harness.client();
    await owner.requestCode(victim).expect(202);

    expect(await compared(victim)).toBe(15);
    await owner.verifyCode(victim, await harness.secretFor(victim, 'LOGIN_CODE')).expect(200);
  });

  it('should get somebody with a new phone in while the address is attacked', async () => {
    const { email: victim, deviceKey } = await harness.client().signIn();
    await guess(victim, 4);

    // The new phone is unknown, and its code is refused for the rest of the day.
    const phone = harness.client();
    await phone.requestCode(victim).expect(202);
    const refused = await phone
      .verifyCode(victim, await harness.secretFor(victim, 'LOGIN_CODE'))
      .expect(429);
    expect(body(refused).error.code).toBe('TOO_MANY_ATTEMPTS');
    expect(Number(refused.headers['retry-after'])).toBeGreaterThan(80_000);
    // The same email carries a link, which no limit on guesses touches.
    const signedIn = await exchange(phone, await linkInInbox(victim)).expect(200);
    expect(body(signedIn).data.deviceKey).toBeTruthy();

    // The old phone never noticed: its codes work as ever.
    const old = harness.client();
    await old.requestCode(victim).set(KNOWN, deviceKey).expect(202);
    await old
      .verifyCode(victim, await harness.secretFor(victim, 'LOGIN_CODE'))
      .set(KNOWN, deviceKey)
      .expect(200);
  });

  it('should keep five guesses a day that strangers cannot use up for a known device', async () => {
    freeze();
    const { email: victim, deviceKey } = await harness.client().signIn();
    // Signing in compared one code already, the right one.
    await guess(victim, 6);
    expect(await compared(victim)).toBe(1 + 20);
    const another = await harness.client().requestCode(victim);
    expect(another.status).toBe(202);

    const owner = harness.client();
    await owner.requestCode(victim).set(KNOWN, deviceKey).expect(202);
    const code = await harness.secretFor(victim, 'LOGIN_CODE');
    for (let i = 0; i < 4; i++) {
      await owner.verifyCode(victim, wrong(code)).set(KNOWN, deviceKey).expect(400);
    }
    await owner.verifyCode(victim, code).set(KNOWN, deviceKey).expect(200);
  });

  it('should stop at twenty-five guesses a day, however many devices are known', async () => {
    freeze();
    const first = await harness.client().signIn();
    const { email: victim } = first;
    const keys = [first.deviceKey];
    for (let i = 0; i < 3; i++) keys.push((await harness.client().signIn(victim)).deviceKey);
    const signingIn = await compared(victim);

    for (let window = 0; window < 3; window++) {
      for (const key of keys) {
        const holder = harness.client();
        await holder.requestCode(victim).set(KNOWN, key);
        const code = await harness.secretFor(victim, 'LOGIN_CODE');
        for (let i = 0; i < 5; i++) await holder.verifyCode(victim, wrong(code)).set(KNOWN, key);
      }
      await guess(victim, 4);
      advance(16 * MINUTE);
    }

    expect((await compared(victim)) - signingIn).toBe(25);
  });

  it('should give a known device its own ration of emails', async () => {
    const { email: victim, deviceKey } = await harness.client().signIn();
    const owner = harness.client();
    // Others behind the same address have already used up what needs no captcha.
    for (let i = 0; i < 2; i++) await owner.requestCode(uniqueEmail()).expect(202);
    const before = (await mailed(victim, 'LOGIN_CODE')).length;

    // Neither a shared address nor a flood of its inbox touches it.
    for (let i = 0; i < 12; i++) await harness.client().requestCode(victim).expect(202);
    for (let i = 0; i < 5; i++) await owner.requestCode(victim).set(KNOWN, deviceKey).expect(202);
    await owner.requestCode(victim).set(KNOWN, deviceKey).expect(429);
    // Ten for the strangers, counting the one of the first sign-in, and five for it.
    expect((await mailed(victim, 'LOGIN_CODE')).length - before).toBe(15);
  });

  it('should not take the device of one address for another', async () => {
    const attacker = await harness.client().signIn();
    const victim = uniqueEmail();
    await guess(victim, 4);
    const client = harness.client();
    await client.requestCode(victim).set(KNOWN, attacker.deviceKey).expect(202);

    await client
      .verifyCode(victim, await harness.secretFor(victim, 'LOGIN_CODE'))
      .set(KNOWN, attacker.deviceKey)
      .expect(429);
  });

  it('should answer alike with an account and without one, at every new limit', async () => {
    const known = (await harness.client().signIn()).email;
    const walk = async (email: string) => {
      const seen: unknown[] = [];
      const note = (response: { status: number; body: unknown }) => {
        const { data, error } = body(response);
        seen.push([response.status, error?.code, data && Object.keys(data)]);
      };
      const stranger = harness.client();
      for (let i = 0; i < 2; i++) note(await stranger.requestCode(email));
      note(await stranger.requestCode(email));
      for (let i = 0; i < 3; i++) {
        note(await stranger.requestCode(email, { captcha: await stranger.solveCaptcha() }));
      }
      for (let i = 0; i < 6; i++) note(await stranger.verifyCode(email, '000000'));
      for (let i = 0; i < 25; i++) note(await harness.client().requestCode(email));
      return seen;
    };

    expect(await walk(known)).toEqual(await walk(uniqueEmail()));
  });

  it('should not tell how many codes somebody else asked for', async () => {
    const user = (await harness.client().signIn()).email;
    await harness.client().signIn(user);
    const accepted = async (email: string) => {
      let count = 0;
      for (let i = 0; i < 12; i++) {
        if ((await harness.client().requestCode(email)).status === 202) count++;
      }
      return count;
    };

    expect(await accepted(user)).toBe(await accepted(uniqueEmail()));
  });

  it('should ask an origin for a captcha from its third email of the hour', async () => {
    const client = harness.client();
    await client.requestCode(uniqueEmail()).expect(202);
    await client.post('/api/v1/auth/link').send({ email: uniqueEmail() }).expect(202);

    const refused = await client.requestCode(uniqueEmail()).expect(400);

    expect(body(refused).error.code).toBe('CAPTCHA_REQUIRED');
    await client.requestCode(uniqueEmail(), { captcha: await client.solveCaptcha() }).expect(202);
  });

  it('should not send from one origin without end while it solves no captcha', async () => {
    freeze();
    const one = harness.client();
    let sent = 0;
    for (let hour = 0; hour < 24; hour++) {
      for (let i = 0; i < 10; i++) {
        if ((await one.requestCode(uniqueEmail())).status === 202) sent++;
      }
      advance(61 * MINUTE);
    }

    expect(sent).toBe(48);
  });

  it('should stop at a daily ration, keeping part for devices that signed in before', async () => {
    const small = await createHarness({ auth: { dailyEmails: 6, reservedEmails: 2 } });
    // A day of its own, far from the emails of every other test.
    freeze(Date.now() + randomInt(1_000, 100_000) * 24 * 60 * MINUTE);
    try {
      const owner = await small.client().signIn();
      const ask = async (email: string, device?: string) => {
        const before = small.outbox.length;
        const request = small.client().requestCode(email);
        const response = await (device ? request.set(KNOWN, device) : request).expect(202);
        expect(body(response).data.requestId).toBeTruthy();
        return small.outbox.length - before;
      };

      for (let i = 0; i < 3; i++) expect(await ask(uniqueEmail())).toBe(1);
      expect(await ask(uniqueEmail())).toBe(0);
      // Knowing the address of somebody who has been here opens nothing.
      expect(await ask(owner.email)).toBe(0);
      // Their own device still gets its code, out of the part kept for them.
      expect(await ask(owner.email, owner.deviceKey)).toBe(1);
      expect(await ask(owner.email, owner.deviceKey)).toBe(1);
      expect(await ask(owner.email, owner.deviceKey)).toBe(0);
      // Every application of a process writes where the first one does.
      expect(harness.logs.join()).toContain('Daily sign-in email limit reached');
    } finally {
      await small.close();
    }
  });

  describe('a device that has signed in before', () => {
    const webSignIn = async (email = uniqueEmail()) => {
      const client = harness.client();
      await client.requestCode(email).expect(202);
      const response = await client
        .verifyCode(email, await harness.secretFor(email, 'LOGIN_CODE'), { platform: 'WEB' })
        .set('Origin', WEB_URL)
        .expect(200);
      const cookies = response.headers['set-cookie'] as unknown as string[];
      const named = (name: string) => cookies.find((cookie) => cookie.startsWith(name))!;
      return { email, response, session: named('__Host-session'), device: named('__Host-known-') };
    };
    const isKnown = async (email: string, header: string, value: string) => {
      // A code from a known device is compared even when strangers used up the day.
      await guess(email, 4);
      const client = harness.client();
      await client.requestCode(email).set(header, value);
      const response = await client
        .verifyCode(email, await harness.secretFor(email, 'LOGIN_CODE'))
        .set(header, value);
      return response.status === 200;
    };
    const known = (deviceKey: string, email: string) => isKnown(email, KNOWN, deviceKey);

    it('should get, on the web, a cookie that scripts cannot read and outlives logout', async () => {
      const { email, response, session, device } = await webSignIn();

      expect(body(response).data.deviceKey).toBeUndefined();
      for (const flag of ['HttpOnly', 'Secure', 'SameSite=Lax', 'Path=/', 'Max-Age=34560000']) {
        expect(device).toContain(flag);
      }
      const logout = await harness
        .client()
        .post('/api/v1/auth/logout')
        .set('Cookie', session.split(';')[0]!)
        .set('Origin', WEB_URL)
        .expect(204);
      expect(String(logout.headers['set-cookie'])).not.toContain('__Host-known-');
      expect(await isKnown(email, 'Cookie', device.split(';')[0]!)).toBe(true);
    });

    it('should keep the same key when it signs in again', async () => {
      const first = await harness.client().signIn();
      const client = harness.client();
      await client.requestCode(first.email).set(KNOWN, first.deviceKey);

      const response = await client
        .verifyCode(first.email, await harness.secretFor(first.email, 'LOGIN_CODE'))
        .set(KNOWN, first.deviceKey)
        .expect(200);

      expect(body(response).data.deviceKey).toBe(first.deviceKey);
    });

    it('should be forgotten when the others are signed out', async () => {
      const stolen = await harness.client().signIn();
      const mine = await harness.client().signIn(stolen.email);

      await harness
        .client()
        .delete('/api/v1/me/sessions')
        .auth(mine.token, bearer)
        .set(KNOWN, mine.deviceKey)
        .expect(204);

      expect(await known(stolen.deviceKey, mine.email)).toBe(false);
      expect(await known(mine.deviceKey, mine.email)).toBe(true);
    });

    it('should follow the account to its new address, alone', async () => {
      const other = await harness.client().signIn();
      const mine = await harness.client().signIn(other.email);
      await harness.client().reauthenticate(mine);
      const next = uniqueEmail();
      await change(mine, harness.client(), next).set(KNOWN, mine.deviceKey).expect(202);

      await harness
        .client()
        .post('/api/v1/me/email/confirm')
        .auth(mine.token, bearer)
        .set(KNOWN, mine.deviceKey)
        .send({ code: await harness.secretFor(next, 'EMAIL_CHANGE_CODE') })
        .expect(200);

      expect(await known(mine.deviceKey, next)).toBe(true);
      expect(await known(other.deviceKey, other.email)).toBe(false);
    });

    it('should be forgotten when the account is deleted', async () => {
      const session = await harness.client().signIn();
      await harness.client().reauthenticate(session);

      await harness.client().delete('/api/v1/me').auth(session.token, bearer).expect(204);

      expect(await known(session.deviceKey, session.email)).toBe(false);
    });
  });
});

describe('behind a proxy nobody told the application about', { timeout: 60_000 }, () => {
  let harness: AccountHarness;

  beforeAll(async () => {
    harness = await createHarness({ trustedHops: 0 });
  });
  afterAll(async () => {
    await harness.close();
  });

  it('should not lock everybody out when one visitor fails five times', async () => {
    const mallory = harness.client();
    const own = uniqueEmail();
    await mallory.requestCode(own).expect(202);
    for (let i = 0; i < 5; i++) await mallory.verifyCode(own, '000000');

    const alice = harness.client();
    const email = uniqueEmail();
    await alice.requestCode(email).expect(202);
    await alice.verifyCode(email, await harness.secretFor(email, 'LOGIN_CODE')).expect(200);
  });
});
