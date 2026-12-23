// Sign-in emails are rationed, and whoever floods the ration must not leave other
// people without a way into their accounts.
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createWorld, dataOf } from '../journeys/world.js';
import type { Person, World } from '../journeys/world.js';
import { at } from './journey-kit.js';

let world: World;

beforeAll(async () => {
  world = await createWorld('sign_in_floods');
}, 120_000);
afterAll(() => world.close());
beforeEach(async () => {
  await world.prisma.rateLimitHit.deleteMany({});
  await world.deliver();
});

let network = 0;
/** A /48 nobody has used yet. */
const elsewhere = () => `2001:db8:${(network += 1).toString(16)}:1::1`;
const mailTo = async (name: string) => (await world.deliver()).filter((mail) => mail.to === name);
const PLATFORM = { platform: 'ANDROID', timeZone: 'Europe/Madrid' };

async function signedUpWithDevice(name: string) {
  const person = at(world.person(name), elsewhere());
  const asked = await person.post('/auth/code').send({ email: person.email }).expect(202);
  const { requestId } = dataOf<{ requestId: string }>(asked);
  const [mail] = await mailTo(name);
  const verified = await person
    .post('/auth/code/verify')
    .send({ email: person.email, code: /\b\d{6}\b/.exec(mail!.text)![0], requestId, ...PLATFORM })
    .expect(200);
  return { person, deviceKey: dataOf<{ deviceKey: string }>(verified).deviceKey };
}

/** Requests from every /64 of one /48, each from an address of its own. */
function flooder() {
  const site = (network += 1).toString(16);
  const attacker = world.person(`flood-${site}`);
  let index = 0;
  return (email: string, device?: string) => {
    const request = at(attacker, `2001:db8:${site}:${(index += 1).toString(16)}::1`)
      .post('/auth/code')
      .send({ email });
    return device ? request.set('X-Known-Device', device) : request;
  };
}

/** A captcha is asked after a couple of emails: the flood solves them. */
async function flood(send: ReturnType<typeof flooder>, emails: string[]) {
  const solver: Person = world.person('solver');
  for (const email of emails) {
    const captcha = await at(solver, elsewhere()).solvedCaptcha();
    await send(email).send({ email, captcha });
  }
}

describe('a flood of sign-in emails', () => {
  it('should leave a new person able to get a code', async () => {
    await flood(
      flooder(),
      Array.from({ length: 210 }, (_, index) => `nobody-${index}-${randomUUID()}@example.test`),
    );
    await world.deliver();
    const newcomer = at(world.person('newcomer'), '192.0.2.70');

    await newcomer.post('/auth/code').send({ email: newcomer.email }).expect(202);

    expect(await mailTo('newcomer')).toHaveLength(1);
  }, 600_000);

  it('should leave the part kept aside for the devices that have signed in', async () => {
    const victim = await signedUpWithDevice('victim');
    const mine = [];
    for (let index = 0; index < 12; index += 1) {
      mine.push(await signedUpWithDevice(`own-${index}`));
      await world.prisma.rateLimitHit.deleteMany({ where: { bucket: 'signup-origin' } });
    }
    // Strangers asking for their own, known, addresses take nothing kept aside.
    for (const own of mine) {
      await flood(
        flooder(),
        Array.from({ length: 12 }, () => own.person.email),
      );
    }
    // Everything strangers may spend is gone.
    for (let index = 0; index < 8; index += 1) {
      await flood(
        flooder(),
        Array.from({ length: 30 }, () => `nobody-${randomUUID()}@example.test`),
      );
    }
    // The attacker also pushes with accounts and devices of their own, from a
    // network of theirs.
    const own48 = flooder();
    for (const own of mine) {
      for (let times = 0; times < 5; times += 1) await own48(own.person.email, own.deviceKey);
    }
    await world.deliver();

    await at(victim.person, '192.0.2.50')
      .post('/auth/code')
      .set('X-Known-Device', victim.deviceKey)
      .send({ email: victim.person.email })
      .expect(202);

    expect(await mailTo('victim')).toHaveLength(1);
  }, 600_000);
});

describe('somebody who keeps asking for one person', () => {
  it('should leave that person a link in their inbox that works from a new device', async () => {
    const victim = await signedUpWithDevice('target');
    let last = '';
    // Everything their address gets from strangers, and twenty wrong guesses.
    for (let index = 0; index < 14; index += 1) {
      const asked = await flooder()(victim.person.email);
      const { requestId } = dataOf<{ requestId: string }>(asked);
      for (let guess = 0; guess < 5 && index < 4; guess += 1) {
        await at(world.person('guesser'), elsewhere())
          .post('/auth/code/verify')
          .send({ email: victim.person.email, code: '000000', requestId, ...PLATFORM });
      }
    }
    for (const mail of await mailTo('target')) last = mail.text;
    // The best part of an hour later: every code has run out and nothing new leaves.
    await world.prisma.$executeRaw`
      UPDATE auth_challenges SET created_at = created_at - interval '59 minutes',
        expires_at = expires_at - interval '59 minutes' WHERE email = ${victim.person.email}`;
    const link = /\/e#([\w.-]+)/.exec(last)![1];

    const byLink = await at(world.person('new-phone'), '192.0.2.80')
      .post('/auth/link/exchange')
      .send({ token: link, ...PLATFORM });

    expect(byLink.status).toBe(200);
  }, 300_000);

  it('should not let a code be typed after its ten minutes, whatever the link lives', async () => {
    const person = at(world.person('slow-typer'), elsewhere());
    const asked = await person.post('/auth/code').send({ email: person.email }).expect(202);
    const { requestId } = dataOf<{ requestId: string }>(asked);
    const [mail] = await mailTo('slow-typer');
    await world.prisma.$executeRaw`
      UPDATE auth_challenges SET created_at = created_at - interval '11 minutes',
        expires_at = expires_at - interval '11 minutes' WHERE email = ${person.email}`;

    await person
      .post('/auth/code/verify')
      .send({ email: person.email, code: /\b\d{6}\b/.exec(mail!.text)![0], requestId, ...PLATFORM })
      .expect(400);
  }, 120_000);
});
