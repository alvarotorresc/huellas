// The emails of a day are shared by everybody, and no single connection may use
// them up, whether or not the devices it types from have signed in before.
import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { CAPTCHA_CONFIG } from '../../src/captcha/captcha.service.js';
import { LIMITS } from '../../src/rate-limit/index.js';
import { codeIn, createWorld, dataOf } from '../journeys/world.js';
import type { World } from '../journeys/world.js';

const ONE_ADDRESS = '203.0.113.99';
const HOUR_AND_A_BIT = 61 * 60_000;

let world: World;

beforeAll(async () => {
  // A proof of work that takes no time: its price is not what is tried here.
  const cheap = { minCounter: 1, maxCounter: 20, ttlSeconds: 600 };
  world = await createWorld('limits_mail', [[CAPTCHA_CONFIG, cheap]]);
});
afterAll(async () => {
  await world.close();
});
afterEach(() => {
  vi.useRealTimers();
});

/** Signs up and keeps what says, later, that this device has been here before. */
async function known(name: string) {
  const person = world.person(`${name}-${randomUUID().slice(0, 6)}`);
  const asked = await person.post('/auth/code').send({ email: person.email }).expect(202);
  const verified = await person
    .post('/auth/code/verify')
    .send({
      email: person.email,
      code: codeIn(await world.deliver()),
      requestId: dataOf<{ requestId: string }>(asked).requestId,
      platform: 'ANDROID',
      timeZone: 'Europe/Madrid',
    })
    .expect(200);
  return { person, key: dataOf<{ deviceKey: string }>(verified).deviceKey };
}

const signInMails = () =>
  world.prisma.notification.count({ where: { key: { in: ['LOGIN_CODE', 'LOGIN_LINK'] } } });

describe('two accounts of one connection, on devices it has used', () => {
  it('cannot leave somebody new without the email to get in', async () => {
    const own = [await known('one'), await known('two')];
    const regular = await known('regular');
    const start = await signInMails();
    const general = () =>
      world.prisma.rateLimitHit.count({ where: { bucket: LIMITS.signInMail.bucket } });
    const shared = await general();
    const began = Date.now();
    vi.useFakeTimers({ toFake: ['Date'] });

    for (let hour = 0; hour < 16; hour += 1) {
      vi.setSystemTime(began + hour * HOUR_AND_A_BIT);
      for (const { person, key } of own) {
        for (let i = 0; i < 5; i += 1) {
          await person
            .post('/auth/code')
            .set('X-Forwarded-For', ONE_ADDRESS)
            .set('X-Known-Device', key)
            .send({ email: person.email });
        }
      }
    }
    // Its share of the part kept for known devices, and what a network may cause.
    expect((await signInMails()) - start).toBeLessThanOrEqual(25);
    // What it takes of the part anybody can use is what any other network takes:
    // what its own devices got came out of the part kept for them.
    expect((await general()) - shared).toBeLessThanOrEqual(LIMITS.codePerOriginDay.limit);
    await world.deliver();
    vi.setSystemTime(began + 16 * HOUR_AND_A_BIT);

    const newcomer = world.person(`new-${randomUUID().slice(0, 6)}`);
    await newcomer
      .post('/auth/code')
      .send({ email: newcomer.email, captcha: await newcomer.solvedCaptcha() })
      .expect(202);
    await regular.person
      .post('/auth/code')
      .set('X-Known-Device', regular.key)
      .send({ email: regular.person.email })
      .expect(202);

    const mails = await world.deliver();
    expect(mails.map((mail) => mail.to).sort()).toEqual(
      [newcomer.name, regular.person.name].sort(),
    );
  }, 120_000);
});
