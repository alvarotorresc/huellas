// A person hears only a few times a day about what falls in their zones, and
// whoever publishes nearby must not be able to use that up and leave the lost
// animal of somebody else unheard.
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CAPTCHA_CONFIG } from '../../src/captcha/captcha.service.js';
import { ZoneAlertLoop } from '../../src/digest/zone-alerts.loop.js';
import { createWorld, hoursAgo, picture } from '../journeys/world.js';
import type { World } from '../journeys/world.js';
import { ALL_DOG, lose } from '../shelters/kit.js';

let world: World;

beforeAll(async () => {
  const cheap = { minCounter: 1, maxCounter: 20, ttlSeconds: 600 };
  world = await createWorld('limits_zones', [[CAPTCHA_CONFIG, cheap]]);
});
afterAll(async () => {
  await world.close();
});

const person = (name: string) => world.person(`${name}-${randomUUID().slice(0, 6)}`);

/** Noon of tomorrow, so that the whole story happens within one day. */
const noon = new Date();
noon.setUTCDate(noon.getUTCDate() + 1);
noon.setUTCHours(11, 0, 0, 0);
const at = (minutes: number) => new Date(noon.getTime() + minutes * 60_000);

/** Somebody with a zone of their own, far from those of the other stories. */
async function neighbourAt(place: { lat: number; lng: number }) {
  const neighbour = await person('neighbour').signUp();
  await neighbour.patch('/me').send({ quietHours: null }).expect(200);
  await neighbour
    .post('/alert-zones')
    .set('Idempotency-Key', randomUUID())
    .send({
      name: 'Casa',
      location: place,
      radiusMeters: 2000,
      notifyReports: true,
      notifySightings: true,
    })
    .expect(201);
  return neighbour;
}

const alertOf = (lostReportId: string) =>
  world.prisma.zoneAlert.findFirstOrThrow({ where: { lostReportId } });

async function seenAt(place: { lat: number; lng: number }) {
  await person('anonymous')
    .report(
      {
        species: 'DOG',
        inCustody: false,
        location: { ...place, source: 'DEVICE' },
        occurredAt: hoursAgo(2),
        colors: ['BLACK'],
      },
      await picture(),
    )
    .then((response) => expect(response.status).toBe(201));
}

describe('a day used up by others', () => {
  it('of sightings nobody signed still has room for a lost animal', async () => {
    const place = { lat: 41.6111, lng: -0.8773 };
    const neighbour = await neighbourAt(place);
    const loop = world.app.get(ZoneAlertLoop);
    for (let i = 0; i < 3; i += 1) {
      await seenAt(place);
      await loop.run(at(i * 20));
    }

    const owner = await person('owner').signUp();
    const report = await lose(owner, { ...ALL_DOG, name: 'Toby' }, place);
    await loop.run(at(80));

    const alert = await alertOf(report.id);
    expect([alert.userId, alert.forDigest]).toEqual([
      (await world.prisma.user.findUniqueOrThrow({ where: { email: neighbour.email } })).id,
      false,
    ]);
    expect(alert.handledAt).not.toBeNull();
  });

  it('takes one of them at most for the reports of one account', async () => {
    const place = { lat: 39.4702, lng: -0.3768 };
    await neighbourAt(place);
    const loop = world.app.get(ZoneAlertLoop);
    const loud = await person('loud').signUp();
    const reports: string[] = [];
    for (let i = 0; i < 3; i += 1) {
      reports.push((await lose(loud, { ...ALL_DOG, name: `Fake ${String(i)}` }, place)).id);
      await loop.run(at(i * 20));
    }

    const owner = await person('owner').signUp();
    const real = await lose(owner, { ...ALL_DOG, name: 'Luna' }, place);
    await loop.run(at(80));

    expect((await alertOf(reports[0]!)).forDigest).toBe(false);
    for (const id of reports.slice(1)) expect((await alertOf(id)).forDigest).toBe(true);
    expect(await alertOf(real.id)).toMatchObject({ forDigest: false, handledAt: at(80) });
  });

  /** As many accounts as alerts fit in a day publish one report each, all heard. */
  async function filledBy(place: { lat: number; lng: number }) {
    const loop = world.app.get(ZoneAlertLoop);
    for (let i = 0; i < 3; i += 1) {
      const loud = await person('loud').signUp();
      await lose(loud, { ...ALL_DOG, name: `Fake ${String(i)}` }, place);
      await loop.run(at(i * 20));
    }
    return loop;
  }

  it('by other accounts still has the lost animal of one more, within the hour', async () => {
    const place = { lat: 37.9922, lng: -1.1307 };
    const neighbour = await neighbourAt(place);
    // Without a summary, what is left for it is never heard.
    await neighbour
      .patch('/me')
      .send({ preferences: { quietDigest: false } })
      .expect(200);
    const loop = await filledBy(place);

    const owner = await person('owner').signUp();
    const real = await lose(owner, { ...ALL_DOG, name: 'Luna' }, place);
    await loop.run(at(45));
    expect(await alertOf(real.id)).toMatchObject({ forDigest: false, handledAt: null });
    await loop.run(at(100));

    const alert = await alertOf(real.id);
    expect(alert).toMatchObject({ forDigest: false, handledAt: at(100) });
    expect(alert.messageKey).toContain('ZONE_NEW_REPORT');
  });

  it('by many accounts gets one message an hour about all the others', async () => {
    const place = { lat: 43.3623, lng: -8.4115 };
    const neighbour = await neighbourAt(place);
    const { id: userId } = await world.prisma.user.findUniqueOrThrow({
      where: { email: neighbour.email },
    });
    /** Messages that have left, each about one thing or about several. */
    const messages = async () => {
      const rows = await world.prisma.zoneAlert.findMany({
        where: { userId, messageKey: { not: null } },
        select: { messageKey: true },
      });
      return new Set(rows.map((row) => row.messageKey)).size;
    };
    const loop = await filledBy(place);
    const later: string[] = [];
    for (const minute of [45, 60, 75, 90]) {
      const other = await person('other').signUp();
      later.push((await lose(other, { ...ALL_DOG, name: `More ${String(minute)}` }, place)).id);
      await loop.run(at(minute));
      expect(await messages()).toBe(3);
    }

    await loop.run(at(100));

    expect(await messages()).toBe(4);
    const alerts = await Promise.all(later.map(alertOf));
    expect(new Set(alerts.map((alert) => alert.messageKey)).size).toBe(1);
    expect(alerts.every((alert) => !alert.forDigest)).toBe(true);
  });
});
