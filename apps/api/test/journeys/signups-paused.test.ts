// The last step of the ladder: no new accounts. Somebody who has just lost a cat
// arrives without one, and is told what they can still do.
import { randomUUID } from 'node:crypto';
import type { CreatedSighting, Switches } from '@huellas/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DISK_PROBE } from '../../src/system-flags/spend.config.js';
import { administrator, ALL_DOG, lose, NEARBY } from '../shelters/kit.js';
import { createWorld, dataOf, errorOf, hoursAgo, picture, summary } from './world.js';
import type { Person, World } from './world.js';

const disk = { percent: 40 };

let world: World;
let admin: Person;
let marta: Person;
let sara: Person;
let lost: { id: string; code: string };

beforeAll(async () => {
  world = await createWorld('signups_paused', [
    [DISK_PROBE, () => Promise.resolve({ used: disk.percent, capacity: 100 })],
  ]);
  admin = await administrator(world);
  marta = await world.person('marta').signUp();
  lost = await lose(marta, { ...ALL_DOG, species: 'CAT', colors: ['GREY'] }, NEARBY);
  sara = world.person('sara');
  await world.deliver();
});

afterAll(async () => {
  await world.close();
});

const tryToSignUp = async (person: Person) => {
  const asked = await person.post('/auth/code').send({ email: person.email }).expect(202);
  const code = /\b\d{6}\b/.exec((await world.deliver()).at(-1)!.text)![0];
  return person.post('/auth/code/verify').send({
    email: person.email,
    code,
    requestId: dataOf<{ requestId: string }>(asked).requestId,
    platform: 'ANDROID',
    timeZone: 'Europe/Madrid',
  });
};

describe('arriving with sign-ups stopped', () => {
  it('should stop them when the disk is about to fill', async () => {
    disk.percent = 93;
    await world.runClocks(new Date());

    const state = dataOf<Switches>(await admin.get('/admin/system-flags').expect(200));
    expect(state).toMatchObject({
      signups: { paused: true, pausedBy: 'SPEND' },
      disk: { percent: 93, level: 3 },
    });
    const status = await sara.get('/status').expect(200);
    expect(dataOf<object>(status)).toEqual({ signupsPaused: true });
    await world.deliver();
  });

  it('should explain it and create no account', async () => {
    const before = await world.prisma.user.count();

    const refused = await tryToSignUp(sara);

    expect([refused.status, errorOf(refused).code]).toEqual([403, 'SIGNUPS_PAUSED']);
    expect(await world.prisma.user.count()).toBe(before);
  });

  it('should keep her address to tell her when they open, and nothing else', async () => {
    await sara
      .post('/signup-waitlist')
      .send({ email: sara.email, captcha: await sara.solvedCaptcha() })
      .expect(202);

    const [entry, ...others] = await world.prisma.signupWaitlistEntry.findMany();
    expect(others).toEqual([]);
    expect(Buffer.from(entry!.emailCiphertext).toString('latin1')).not.toContain('sara');
    expect(await world.deliver()).toEqual([]);
  });

  it('should not let her publish the report, which needs an account', async () => {
    const response = await sara
      .post('/lost-reports')
      .set('Idempotency-Key', randomUUID())
      .send({ animal: { species: 'CAT' } });

    expect(response.status).toBe(401);
  });

  it('should let her report her cat as seen, with a captcha and a link to edit it', async () => {
    const seen = await sara.report(
      {
        species: 'CAT',
        inCustody: false,
        location: { ...NEARBY, source: 'DEVICE' },
        occurredAt: hoursAgo(2),
        colors: ['GREY'],
        contact: { email: sara.email },
      },
      await picture(),
    );

    expect(seen.status).toBe(201);
    expect(dataOf<CreatedSighting>(seen).sightingToken).toBeTruthy();
    expect(summary(await world.deliver())).toContain('SIGHTING_MAGIC_LINK → sara');
  });

  it('should let her read, explore and search by code', async () => {
    await sara.get(`/public/codes/${lost.code}`).expect(200);
    await sara.get(`/public/explore?lat=${NEARBY.lat}&lng=${NEARBY.lng}&radiusKm=10`).expect(200);
  });

  it('should still tell owners what matters, and let accounts in', async () => {
    const finder = world.person('finder');
    const seen = dataOf<CreatedSighting>(
      await finder.report(
        {
          species: 'CAT',
          inCustody: false,
          location: { ...NEARBY, source: 'DEVICE' },
          occurredAt: hoursAgo(1),
          colors: ['GREY'],
          contact: { email: finder.email },
        },
        await picture(),
      ),
    );
    await finder
      .post(`/sightings/${seen.sighting.id}/links`)
      .set('x-sighting-token', seen.sightingToken)
      .send({ reportCodes: [lost.code] })
      .expect(200);
    expect(summary(await world.deliver())).toContain('SIGHTING_LINKED → marta');

    const device = world.person('marta-new-phone');
    Object.assign(device, { email: marta.email });
    expect((await tryToSignUp(device)).status).toBe(200);
    await world.deliver();
  });

  it('should write to her once when they open again, and forget the address', async () => {
    disk.percent = 50;

    await world.runClocks(new Date());
    await world.runClocks(new Date());
    await world.deliver();

    const mails = world.directMails.filter((mail) => mail.to === 'sara');
    expect(mails).toHaveLength(1);
    expect(mails[0]!.text).toContain('Ya están abiertas');
    expect(await world.prisma.signupWaitlistEntry.count()).toBe(0);
    expect((await tryToSignUp(sara)).status).toBe(200);
  });
});
