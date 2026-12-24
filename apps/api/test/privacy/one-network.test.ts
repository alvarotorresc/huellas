// A home connection with IPv6 has thousands of /64 networks to speak from: what an
// address may do is also bounded for the whole /48, and no flood of one owner's
// report turns into a flood of messages.
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createWorld, dataOf } from '../journeys/world.js';
import type { Person, World } from '../journeys/world.js';
import { at, publish, sighting } from './journey-kit.js';

let world: World;
let place = 0;
const corner = () => {
  place += 1;
  return { lat: 37.6 + place * 0.4, lng: -5.2 };
};

beforeAll(async () => {
  world = await createWorld('one_network');
}, 120_000);
afterAll(() => world.close());

/** Another /64 of the same /48 for every number. */
const within = (site: string, index: number) => `2001:db8:${site}:${index.toString(16)}::1`;

/** Asks for a code and types it, solving the captcha when one is asked for. */
async function signsUp(person: Person): Promise<boolean> {
  const { email } = person;
  const captcha = await person.solvedCaptcha();
  const asked = await person.post('/auth/code').send({ email, captcha }).expect(202);
  const [mail] = (await world.deliver()).filter((sent) => sent.key === 'LOGIN_CODE');
  const typed = await person.post('/auth/code/verify').send({
    email,
    code: /\b\d{6}\b/.exec(mail!.text)![0],
    requestId: dataOf<{ requestId: string }>(asked).requestId,
    platform: 'ANDROID',
    timeZone: 'Europe/Madrid',
  });
  return typed.status === 200;
}

describe('one /48', () => {
  it('should make no more accounts in a day than a few addresses would', async () => {
    let accounts = 0;
    for (let index = 0; index < 20; index += 1) {
      const person = at(world.person(`farm-${index}`), within('77', index));
      if (await signsUp(person)) accounts += 1;
    }

    expect(accounts).toBe(9);
    // The rest of the internet is not affected.
    expect(await signsUp(at(world.person('elsewhere'), '192.0.2.7'))).toBe(true);
  }, 300_000);

  it('should publish no more anonymous sightings than a few addresses would', async () => {
    const here = corner();
    let published = 0;
    for (let index = 0; index < 20; index += 1) {
      const nobody = at(world.person(randomUUID()), within('78', index));
      try {
        await sighting(world, null, { place: here, account: nobody });
        published += 1;
      } catch {
        // Refused.
      }
    }
    expect(published).toBe(9);
  }, 300_000);
});

describe('urgent messages to an owner', () => {
  it('should send the first of the day at once and group the rest by the hour', async () => {
    const here = corner();
    const owner = await world.person('harassed').signUp();
    const report = await publish(owner, { place: here });
    await world.deliver();

    for (let index = 0; index < 9; index += 1) {
      const nobody = at(world.person(randomUUID()), `203.0.113.${index + 1}`);
      await sighting(world, null, {
        place: here,
        account: nobody,
        extra: { fromReportCode: report.code },
      });
    }
    const mine = async (when: Date) =>
      (await world.deliver(when)).filter((mail) => mail.to === 'harassed');
    const atOnce = await mine(new Date());
    const later = await mine(new Date(Date.now() + 3_600_000));

    expect(atOnce).toHaveLength(5);
    expect(later).toHaveLength(1);
    // Nothing is lost: all of them are there to be looked at.
    const listed = await owner.get(`/lost-reports/${report.id}/matches`).expect(200);
    expect(dataOf<unknown[]>(listed)).toHaveLength(9);
  }, 300_000);
});
