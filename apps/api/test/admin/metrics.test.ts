// The ten figures, over one small story whose numbers can be told by heart.
import type { Metrics, OwnerMatch } from '@huellas/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createWorld, dataOf } from '../journeys/world.js';
import type { Person, World } from '../journeys/world.js';
import { administrator, ALL_DOG, lose } from '../shelters/kit.js';
import { publishSeen, recorded } from './kit.js';

const HOUR_MS = 60 * 60 * 1000;
let world: World;
let admin: Person;
let owner: Person;
let finder: Person;

beforeAll(async () => {
  world = await createWorld('metrics');
  admin = await administrator(world);
});

afterAll(async () => {
  await world.close();
});

const read = async (query = '') =>
  dataOf<Metrics>(await admin.get(`/admin/metrics${query}`).expect(200));

describe('the figures of the service', () => {
  it('should be empty, without ratios, before anything happens', async () => {
    const metrics = await read();

    expect(metrics).toMatchObject({
      reunions: 0,
      matchPrecision: { count: 0, total: 0, ratio: null },
      hoursToFirstNotice: { median: null, reports: 0 },
    });
  });

  it('should count a dog found through the person who had it', async () => {
    owner = await world.person('owner').signUp();
    finder = world.person('finder');
    const report = await lose(owner, { ...ALL_DOG, name: 'Toby' });
    const { sighting, sightingToken } = await publishSeen(finder, {
      inCustody: true,
      currentLocation: 'HOME',
    });
    await finder
      .post(`/sightings/${sighting.id}/links`)
      .set('x-sighting-token', sightingToken)
      .send({ reportCodes: [report.code] })
      .expect(200);
    await world.deliver();
    const [match] = dataOf<OwnerMatch[]>(
      await owner.get(`/lost-reports/${report.id}/matches`).expect(200),
    );
    await owner.post(`/matches/${match!.id}/decision`).send({ status: 'ACCEPTED' }).expect(200);
    await owner
      .post(`/lost-reports/${report.id}/close`)
      .send({ reason: 'FOUND', resolvingMatchId: match!.id })
      .expect(200);
    await world.deliver();
    // Sign-ups given up are counted by a clock, once no link can finish them.
    await world.runClocks(new Date(Date.now() + 3 * HOUR_MS));
    await world.runClocks(new Date(Date.now() + 4 * HOUR_MS));

    const metrics = await read();

    const one = { count: 1, total: 1, ratio: 1 };
    expect(metrics).toMatchObject({
      reunions: 1,
      matchPrecision: one,
      hoursToFirstNotice: { reports: 1 },
      criticalNotifications: { sent: 1, delivered: 0, opened: 0 },
      anonymousSightings: 1,
      // The administrator and the owner asked for a code and got their account.
      signups: { count: 2, total: 2, ratio: 1 },
      shelters: { verified: 0, active: 0 },
      adoptions: 0,
      answeredSightings: { ...one, withinHours: 24 },
      outcomeNotified: one,
    });
    const text = JSON.stringify(metrics);
    expect(text).not.toContain(finder.email);
    expect(text).not.toContain(owner.email);
    expect(await recorded(world)).toContain('METRICS_VIEWED');
  });

  it('should count somebody who asked for a code and never typed it', async () => {
    const before = (await read()).signups;
    // The clocks of the tests run in the future: the count goes on from now.
    const state = { until: new Date().toISOString() };
    await world.prisma.systemFlag.update({
      where: { key: 'metrics.signups' },
      data: { value: state },
    });
    const person = world.person('gave-up');
    await person.post('/auth/code').send({ email: person.email }).expect(202);
    await person.post('/auth/code').send({ email: person.email }).expect(202);
    // Whoever has an account is not signing up again.
    await world.person('returning').post('/auth/code').send({ email: owner.email }).expect(202);
    await world.deliver();

    // While the link still works, they may finish.
    await world.runClocks(new Date(Date.now() + 5 * 60 * 1000));
    expect((await read()).signups.total).toBe(before.total);

    await world.runClocks(new Date(Date.now() + 3 * HOUR_MS));
    await world.runClocks(new Date(Date.now() + 4 * HOUR_MS));

    const after = (await read()).signups;
    expect([after.count, after.total]).toEqual([before.count, before.total + 1]);
  });

  it('should count a sign-up as started as soon as it is finished', async () => {
    await world.prisma.systemFlag.update({
      where: { key: 'metrics.signups' },
      data: { value: { until: new Date().toISOString() } },
    });
    const before = (await read()).signups;

    await world.person('quick').signUp();

    // No clock has run since: it cannot be finished and not started.
    const after = (await read()).signups;
    expect([after.count, after.total]).toEqual([before.count + 1, before.total + 1]);

    // And the clock does not count it a second time.
    await world.runClocks(new Date(Date.now() + 3 * HOUR_MS));
    expect((await read()).signups.total).toBe(after.total);
  });

  it('should count an account made without a code as started and finished', async () => {
    const before = (await read()).signups;

    await world.prisma.user.create({ data: { email: 'through-google@example.test' } });

    const after = (await read()).signups;
    expect([after.count, after.total]).toEqual([before.count + 1, before.total + 1]);
  });

  it('should still answer over figures where more sign-ups ended than began', async () => {
    // What was counted before started and finished were written at the same time.
    const ended = Array.from({ length: 3 }, () => ({ name: 'signup_completed' as const }));
    await world.prisma.productEvent.createMany({ data: ended });

    const { signups } = await read();

    expect(signups.count).toBeGreaterThan(signups.total);
    expect(signups.ratio).toBe(1);
  });

  it('should count only what happened between the two dates', async () => {
    const before = await read('?from=2000-01-01T00:00:00Z&to=2000-02-01T00:00:00Z');

    expect(before).toMatchObject({ reunions: 0, anonymousSightings: 0 });
    await admin.get('/admin/metrics?answerHours=0').expect(400);
  });
});
