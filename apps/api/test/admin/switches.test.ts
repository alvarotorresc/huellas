// What can be switched off, by hand or by the service when room runs short, and
// that none of it reaches what an owner depends on.
import { randomUUID } from 'node:crypto';
import type { CreatedSighting, Suspension, Switches } from '@huellas/shared';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { SPEND } from '../../src/common/ports/spend.port.js';
import type { Spend } from '../../src/common/ports/spend.port.js';
import { DISK_PROBE } from '../../src/system-flags/spend.config.js';
import { createWorld, dataOf, errorOf, picture } from '../journeys/world.js';
import type { Person, World } from '../journeys/world.js';
import { administrator, ALL_DOG, lose, NEARBY, REFUGE } from '../shelters/kit.js';
import { publishSeen, seen } from './kit.js';

/** As much of the disk as the test says. */
const disk = { percent: 20 };

let world: World;
let admin: Person;
let owner: Person;

beforeAll(async () => {
  vi.stubEnv('MAIL_DAILY_CAP', '100');
  world = await createWorld('switches', [
    [DISK_PROBE, () => Promise.resolve({ used: disk.percent, capacity: 100 })],
  ]);
  admin = await administrator(world);
  owner = await world.person('owner').signUp();
});

afterAll(async () => {
  await world.close();
});

const switches = async () => dataOf<Switches>(await admin.get('/admin/system-flags').expect(200));

const suspend = async (body: object) =>
  dataOf<Suspension>(
    await admin
      .post('/admin/suspensions')
      .send({ reason: 'A wave of invented sightings', ...body })
      .expect(201),
  );

const anonymous = async (changes: object = {}) => {
  const person = world.person('anonymous');
  return person.report(seen(person, changes));
};

describe('suspending anonymous publication', () => {
  let area: Suspension;
  const elsewhere = { location: { lat: 40.4168, lng: -3.7038, source: 'DEVICE' } };

  it('should stop whoever has no account, in that area only', async () => {
    area = await suspend({ scope: 'AREA', location: NEARBY, radiusMeters: 3000 });

    const inside = await anonymous();
    const outside = await anonymous(elsewhere);

    expect([inside.status, errorOf(inside).code]).toEqual([403, 'ANONYMOUS_POSTING_SUSPENDED']);
    expect(outside.status).toBe(201);
  });

  it('should not let an anonymous sighting be moved into the area', async () => {
    const person = world.person('mover');
    const published = await publishSeen(person, elsewhere);
    const move = (location: object) =>
      person
        .patch(`/sightings/${published.sighting.id}`)
        .set('x-sighting-token', published.sightingToken)
        .send({ location });

    const refused = await move({ ...NEARBY, source: 'DEVICE' });

    expect([refused.status, errorOf(refused).code]).toEqual([403, 'ANONYMOUS_POSTING_SUSPENDED']);
    // Elsewhere, and everything but the place, can still be corrected.
    expect((await move({ lat: 40.42, lng: -3.7, source: 'DEVICE' })).status).toBe(200);
  });

  it('should leave accounts, reports and messages as they were', async () => {
    const report = await lose(owner, { ...ALL_DOG, name: 'Toby' });
    await owner.report(seen(owner)).then((response) => expect(response.status).toBe(201));
    const neighbour = await world.person('neighbour').signUp();
    const sighting = await neighbour.report(seen(neighbour));
    expect(sighting.status).toBe(201);
    await neighbour
      .post(`/sightings/${dataOf<CreatedSighting>(sighting).sighting.id}/links`)
      .send({ reportCodes: [report.code] })
      .expect(200);

    expect((await world.deliver()).map(({ key }) => key)).toContain('SIGHTING_LINKED');
  });

  it('should be lifted once, however many ask at the same time', async () => {
    const answers = await Promise.all([
      admin.post(`/admin/suspensions/${area.id}/lift`),
      admin.post(`/admin/suspensions/${area.id}/lift`),
    ]);

    expect(answers.map((answer) => answer.status).sort()).toEqual([200, 409]);
    expect((await anonymous()).status).toBe(201);
  });

  it('should cover everything when global, until its end comes', async () => {
    const past = await admin
      .post('/admin/suspensions')
      .send({ scope: 'GLOBAL', reason: 'x', endsAt: '2000-01-01T00:00:00Z' });
    expect(past.status).toBe(400);
    const endsAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    const global = await suspend({ scope: 'GLOBAL', endsAt });
    expect((await anonymous(elsewhere)).status).toBe(403);

    await world.runClocks(new Date(Date.parse(endsAt) + 1000));

    const list = dataOf<Suspension[]>(await admin.get('/admin/suspensions').expect(200));
    expect(list.find((item) => item.id === global.id)).toMatchObject({
      status: 'LIFTED',
      liftedAt: endsAt,
    });
    await world.deliver();
  });
});

describe('stopping new accounts', () => {
  const newcomer = () => world.person('newcomer');
  const status = async () =>
    dataOf<{ signupsPaused: boolean }>(await newcomer().get('/status').expect(200));

  const signUp = async (person: Person) => {
    const asked = await person.post('/auth/code').send({ email: person.email }).expect(202);
    const mails = await world.deliver();
    const code = /\b\d{6}\b/.exec(mails.at(-1)!.text)![0];
    return person.post('/auth/code/verify').send({
      email: person.email,
      code,
      requestId: dataOf<{ requestId: string }>(asked).requestId,
      platform: 'ANDROID',
      timeZone: 'Europe/Madrid',
    });
  };

  it('should refuse newcomers, not whoever has an account', async () => {
    await admin.put('/admin/system-flags/signups').send({ paused: true }).expect(204);

    const refused = await signUp(newcomer());
    // The owner, on a new device.
    const device = newcomer();
    Object.assign(device, { email: owner.email });
    const known = await signUp(device);

    expect(await status()).toEqual({ signupsPaused: true });
    expect([refused.status, errorOf(refused).code]).toEqual([403, 'SIGNUPS_PAUSED']);
    expect(known.status).toBe(200);
    expect((await anonymous()).status).toBe(201);
    expect((await switches()).signups).toEqual({ paused: true, pausedBy: 'ADMIN' });
    await world.deliver();
  });

  it('should keep an address to tell it when they open, and then forget it', async () => {
    const waiting = newcomer();
    const join = async (email: string, captcha = true) =>
      waiting.post('/signup-waitlist').send({
        email,
        ...(captcha && { captcha: await waiting.solvedCaptcha() }),
      });

    expect((await join(waiting.email, false)).status).toBe(400);
    for (let i = 0; i < 3; i++) expect((await join(waiting.email)).status).toBe(202);
    expect((await join(waiting.email)).status).toBe(429);
    const rows = await world.prisma.signupWaitlistEntry.findMany();
    expect(rows).toHaveLength(1);
    expect(Buffer.from(rows[0]!.emailCiphertext).toString('latin1')).not.toContain(waiting.email);

    await world.runClocks(new Date());
    await world.deliver();
    expect(world.directMails.filter((mail) => mail.to === waiting.name)).toEqual([]);

    await admin.put('/admin/system-flags/signups').send({ paused: false }).expect(204);
    await world.runClocks(new Date());
    await world.runClocks(new Date());
    await world.deliver();

    expect(world.directMails.filter((mail) => mail.to === waiting.name)).toHaveLength(1);
    expect(await world.prisma.signupWaitlistEntry.count()).toBe(0);
    expect(await status()).toEqual({ signupsPaused: false });
  });
});

describe('the ladder of what is given up', () => {
  const emails = (count: number) =>
    world.prisma.notification.createMany({
      data: Array.from({ length: count }, () => ({
        key: 'REPORT_REMINDER' as const,
        channel: 'EMAIL' as const,
        status: 'SENT' as const,
        sentAt: new Date(),
        dedupeKey: randomUUID(),
      })),
    });
  const held = async (key: Parameters<Spend['holdMail']>[0], later: number) =>
    (await world.app.get<Spend>(SPEND).holdMail(key, new Date(Date.now() + later))) !== null;

  it('should hold the mail that can wait, and never what an owner depends on', async () => {
    await world.prisma.notification.deleteMany({ where: { channel: 'EMAIL' } });
    expect(await held('REPORT_REMINDER', 0)).toBe(false);

    await emails(80);
    expect((await switches()).mail).toMatchObject({ percent: 80, level: 2 });
    // The count is kept for half a minute.
    expect(await held('REPORT_REMINDER', 60_000)).toBe(true);
    expect(await held('CONTENT_REMOVED', 60_000)).toBe(false);

    await emails(10);
    expect(await held('CONTENT_REMOVED', 120_000)).toBe(true);
    for (const key of [
      'LOGIN_CODE',
      'SIGHTING_MAGIC_LINK',
      'SIGHTING_LINKED',
      'STRONG_MATCH',
      'CONTACT_PERMISSION_REQUESTED',
    ] as const) {
      expect([key, await held(key, 120_000)]).toEqual([key, false]);
    }
    await world.prisma.notification.deleteMany({ where: { channel: 'EMAIL' } });
  });

  it('should allow one photo fewer per report from sixty per cent of the disk', async () => {
    const draft = await owner
      .post('/lost-reports')
      .set('Idempotency-Key', randomUUID())
      .send({ animal: { species: 'CAT' } })
      .expect(201);
    const add = async () =>
      (
        await owner
          .post(`/lost-reports/${dataOf<{ id: string }>(draft).id}/photos`)
          .set('Idempotency-Key', randomUUID())
          .attach('file', await picture(), 'cat.jpg')
      ).status;

    disk.percent = 60;
    expect([await add(), await add(), await add()]).toEqual([201, 201, 409]);
    disk.percent = 20;
    expect(await add()).toBe(201);
  });

  it('should make photos smaller from sixty per cent of the disk', async () => {
    const width = async () => {
      const person = world.person('photographer');
      const photo = await picture(2000);
      const published = await publishSeen(person, {
        location: { ...REFUGE, source: 'DEVICE' },
      });
      await person
        .put(`/sightings/${published.sighting.id}/photo`)
        .set('x-sighting-token', published.sightingToken)
        .attach('photo', photo, 'big.jpg')
        .expect(200);
      const stored = await world.prisma.photo.findFirstOrThrow({
        where: { sightingId: published.sighting.id },
      });
      return stored.width;
    };

    expect(await width()).toBe(1600);
    disk.percent = 60;
    expect(await width()).toBe(1200);
    disk.percent = 20;
    await world.deliver();
  });

  it('should stop new accounts at ninety per cent of the disk, and undo it by itself', async () => {
    const round = async (percent: number) => {
      disk.percent = percent;
      await world.runClocks(new Date());
      return (await switches()).signups;
    };

    expect(await round(89)).toEqual({ paused: false, pausedBy: null });
    expect(await round(92)).toEqual({ paused: true, pausedBy: 'SPEND' });
    expect(await round(70)).toEqual({ paused: false, pausedBy: null });

    // The administrator has the last word while the disk is still full.
    expect(await round(95)).toEqual({ paused: true, pausedBy: 'SPEND' });
    await admin.put('/admin/system-flags/signups').send({ paused: false }).expect(204);
    expect(await round(95)).toEqual({ paused: false, pausedBy: null });
    expect(await round(20)).toEqual({ paused: false, pausedBy: null });
    expect(await round(95)).toEqual({ paused: true, pausedBy: 'SPEND' });
    expect(await round(20)).toEqual({ paused: false, pausedBy: null });
    // What a person had switched off stays off.
    await admin.put('/admin/system-flags/signups').send({ paused: true }).expect(204);
    expect(await round(20)).toEqual({ paused: true, pausedBy: 'ADMIN' });
    await admin.put('/admin/system-flags/signups').send({ paused: false }).expect(204);
    await world.deliver();
  });
});
