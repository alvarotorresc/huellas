// Zone alerts from publication to the browser: real accounts, database, outbox and
// push encryption; only the push services are stand-ins. Each test is somewhere
// else, so that the zones of one do not hear about what another publishes.
import { publicPoint } from '@huellas/shared';
import type { ZoneAlert } from '@huellas/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { NOTIFICATION_PORT } from '../common/ports/notification.port.js';
import type { NotificationPort } from '../common/ports/notification.port.js';
import { wallClock } from '../notifications/quiet-hours.js';
import { createPushApp } from '../push/testing/app.js';
import type { Person, PushApp } from '../push/testing/app.js';
import { alertsOf, north } from './testing/alerts.js';
import type { Alerts, Point } from './testing/alerts.js';
import { ZoneFanout } from '../zones/zone-fanout.js';
import { ZoneAlertLoop } from './zone-alerts.loop.js';

const MINUTE = 60_000;

let world: PushApp;
let alerts: Alerts;
let places = 0;

/** A place of its own, more than the widest zone away from the others. */
const somewhere = (): Point => ({ lat: 38.1 + 0.12 * ++places, lng: -4.5 });

const later = (minutes: number, from = new Date()) => new Date(from.getTime() + minutes * MINUTE);
/** Noon in Spain some day of January: nobody's quiet hours, no change of clocks. */
const noon = (day: number) => new Date(`2027-01-${String(day).padStart(2, '0')}T11:00:00Z`);

beforeAll(async () => {
  world = await createPushApp('zone_alerts');
  alerts = alertsOf(world);
});
afterAll(() => world.close());

/** A new place for a report: its exact point and the one published for it. */
const movedTo = ({ lat, lng }: Point) => {
  const published = publicPoint({ lat, lng });
  return { exactLat: lat, exactLng: lng, publicLat: published.lat, publicLng: published.lng };
};

const titles = (heard: { title: string }[]) => heard.map(({ title }) => title);

describe('a report published in somebody’s zone', () => {
  it('should reach them at once, naming their zone and nothing about the place', async () => {
    const place = somewhere();
    const neighbour = await alerts.listener(north(place, 0.005));
    const report = await alerts.loss(place);

    await alerts.run();

    const [message] = alerts.heard(neighbour);
    expect(message).toMatchObject({
      kind: 'nearby',
      title: 'Toby se ha perdido cerca de ti',
      body: 'En tu zona «Casa». Mira su foto por si te suena.',
    });
    const text = JSON.stringify(message);
    for (const secret of [report.exactLocation!.lat, report.location!.lat, 'Triana']) {
      expect(text).not.toContain(String(secret));
    }
  });

  it('should not reach who is out of reach, muted, not asking or the owner', async () => {
    const place = somewhere();
    const far = await alerts.listener(north(place, 0.05));
    const muted = await alerts.listener(place);
    await world.prisma.alertZone.updateMany({
      where: { userId: muted.userId },
      data: { status: 'MUTED' },
    });
    const seenOnly = await alerts.listener(place);
    await world.prisma.alertZone.updateMany({
      where: { userId: seenOnly.userId },
      data: { notifyReports: false },
    });
    const near = await alerts.listener(place);
    const report = await alerts.loss(place);
    const owner = await world.prisma.lostReport.findUniqueOrThrow({ where: { id: report.id } });
    await world.prisma.alertZone.create({
      data: { userId: owner.ownerUserId!, slot: 1, name: 'Mine', ...place, radiusMeters: 2000 },
    });

    await alerts.run();

    expect(alerts.heard(near)).toHaveLength(1);
    for (const nobody of [far, muted, seenOnly]) expect(alerts.heard(nobody)).toEqual([]);
    expect(await world.prisma.zoneAlert.count({ where: { userId: owner.ownerUserId! } })).toBe(0);
  });

  it('should arrive once when two zones hold it, naming the closest', async () => {
    const place = somewhere();
    const person = await alerts.listener(north(place, 0.008));
    await alerts.zone(person, 'Trabajo', north(place, 0.002));
    await alerts.loss(place);

    await alerts.run();

    expect(alerts.heard(person).map(({ body }) => body)).toEqual([
      'En tu zona «Trabajo». Mira su foto por si te suena.',
    ]);
  });

  it('should reach the new neighbours when it moves, and nobody twice', async () => {
    const place = somewhere();
    const elsewhere = north(place, 0.07);
    const before = await alerts.listener(place);
    const after = await alerts.listener(elsewhere);
    const report = await alerts.loss(place);
    await alerts.run();

    for (const point of [elsewhere, place, elsewhere]) {
      await world.prisma.lostReport.update({
        where: { id: report.id },
        data: movedTo(point),
      });
      await alerts.run(later(30));
    }

    expect(alerts.heard(before)).toHaveLength(1);
    expect(alerts.heard(after)).toHaveLength(1);
  });

  it('should say nothing when it closes before the alert leaves', async () => {
    const place = somewhere();
    const neighbour = await alerts.listener(place);
    const report = await alerts.loss(place);
    await world.prisma.lostReport.update({
      where: { id: report.id },
      data: { status: 'CLOSED', closedAt: new Date(), closeReason: 'FOUND' },
    });

    await alerts.run();

    expect(alerts.heard(neighbour)).toEqual([]);
  });

  it('should take back a message still waiting when it closes', async () => {
    const place = somewhere();
    const neighbour = await alerts.listener(place);
    const report = await alerts.loss(place);
    await world.app.get(ZoneAlertLoop).run(new Date());
    await world.prisma.lostReport.update({
      where: { id: report.id },
      data: { status: 'CLOSED', closedAt: new Date(), closeReason: 'OTHER' },
    });

    await world.dispatch();

    expect(alerts.heard(neighbour)).toEqual([]);
    expect(
      await world.prisma.notification.findMany({ where: { recipientUserId: neighbour.userId } }),
    ).toMatchObject([{ status: 'CANCELLED' }]);
  });
});

describe('a sighting published in somebody’s zone', () => {
  it('should reach them, saying whether somebody holds the animal', async () => {
    const place = somewhere();
    const neighbour = await alerts.listener(place);

    await alerts.sighting(place, {
      inCustody: true,
      currentLocation: 'HOME',
      contact: { email: 'a@example.test' },
    });
    await alerts.run();

    expect(alerts.heard(neighbour)).toMatchObject([
      {
        title: 'Alguien ha encontrado un perro cerca de ti',
        body: 'Lo tiene consigo, en tu zona «Casa». ¿Te suena?',
      },
    ]);
  });

  it('should not reach its author, nor the owner it is linked to, who is told anyway', async () => {
    const place = somewhere();
    const author = await alerts.listener(place);
    const owner = await alerts.listener(place);
    const neighbour = await alerts.listener(place);
    const report = await alerts.loss(place);
    await world.prisma.lostReport.update({
      where: { id: report.id },
      data: { ownerUserId: owner.userId },
    });

    await alerts.sighting(place, { fromReportCode: report.code }, author);
    await alerts.run();

    expect(titles(alerts.heard(owner))).toEqual(['Alguien ha visto a Toby']);
    expect(alerts.heard(author).map(({ title }) => title)).toEqual([
      'Toby se ha perdido cerca de ti',
    ]);
    expect(titles(alerts.heard(neighbour))).toEqual(['2 cosas nuevas cerca de ti']);
  });
});

describe('how often alerts arrive', () => {
  it('should send the first at once and group what comes within fifteen minutes', async () => {
    const place = somewhere();
    const neighbour = await alerts.listener(place);
    const start = noon(5);
    await alerts.sighting(place);
    await alerts.run(start);

    await alerts.sighting(place);
    await alerts.run(later(5, start));
    await alerts.loss(place);
    await alerts.run(later(10, start));
    expect(alerts.heard(neighbour)).toHaveLength(1);

    await alerts.run(later(15, start));

    expect(alerts.heard(neighbour)).toMatchObject([
      { title: 'Han visto un perro cerca de ti' },
      { title: '2 cosas nuevas cerca de ti', body: 'Perdidos: 1. Vistos: 1. En «Casa».' },
    ]);
  });

  it('should send three a day, and keep the rest for the next morning', async () => {
    const place = somewhere();
    const neighbour = await alerts.listener(place);
    for (let hour = 0; hour < 5; hour++) {
      await alerts.sighting(place);
      await alerts.run(later(hour * 60, noon(6)));
    }
    expect(alerts.heard(neighbour)).toHaveLength(3);

    await alerts.run(new Date('2027-01-07T07:59:00Z'));
    expect(alerts.heard(neighbour)).toHaveLength(3);
    await alerts.run(new Date('2027-01-07T08:00:00Z'));
    await alerts.run(new Date('2027-01-07T08:01:00Z'));

    expect(alerts.heard(neighbour).slice(3)).toMatchObject([
      {
        title: 'Novedades cerca de ti',
        body: 'Lo que no cabía en las alertas del día. Perdidos: 0. Vistos: 2. En «Casa».',
      },
    ]);
  });

  it('should let whoever wants more ask for up to ten a day', async () => {
    const place = somewhere();
    const neighbour = await alerts.listener(place);
    const patch = (zoneAlertDailyCap: number) =>
      neighbour.as(neighbour.client.patch('/api/v1/me')).send({ zoneAlertDailyCap });
    await patch(11).expect(400);
    await patch(5).expect(200);

    for (let hour = 0; hour < 6; hour++) {
      await alerts.sighting(place);
      await alerts.run(later(hour * 60, noon(8)));
    }

    expect(alerts.heard(neighbour)).toHaveLength(5);
  });
});

/** Quiet from eleven at night to eight, on the clock of the device. */
const quiet = { quietHoursStartMinute: 23 * 60, quietHoursEndMinute: 8 * 60 };

describe('quiet hours', () => {
  it('should hold what happens and tell it all in one summary when they end', async () => {
    const place = somewhere();
    const sleeper = await alerts.listener(place, { data: quiet });
    await alerts.sighting(place);
    await alerts.run(new Date('2027-01-09T22:40:00Z'));
    await alerts.loss(place);
    await alerts.run(new Date('2027-01-10T02:00:00Z'));
    expect(alerts.heard(sleeper)).toEqual([]);

    await alerts.run(new Date('2027-01-10T07:00:00Z'));
    await alerts.run(new Date('2027-01-10T07:05:00Z'));

    expect(alerts.heard(sleeper)).toMatchObject([
      {
        title: 'Novedades cerca de ti',
        body: 'Llegaron mientras tenías las alertas en silencio. Perdidos: 1. Vistos: 1. En «Casa».',
      },
    ]);
    // The summary does not count among the three of the day.
    for (let hour = 1; hour <= 4; hour++) {
      await alerts.sighting(place);
      await alerts.run(new Date(`2027-01-10T${String(8 + hour).padStart(2, '0')}:00:00Z`));
    }
    expect(alerts.heard(sleeper)).toHaveLength(4);
  });

  it('should send nothing to whoever turned the summary off', async () => {
    const place = somewhere();
    const sleeper = await alerts.listener(place, {
      data: { ...quiet, quietDigestEnabled: false },
    });
    await alerts.sighting(place);
    await alerts.run(new Date('2027-01-09T23:30:00Z'));
    await alerts.run(new Date('2027-01-10T07:00:00Z'));
    await alerts.run(new Date('2027-01-10T12:00:00Z'));

    expect(alerts.heard(sleeper)).toEqual([]);
  });

  it('should follow the device: at night in Madrid it is still evening in the Canaries', async () => {
    const place = somewhere();
    const peninsula = await alerts.listener(place, { data: quiet });
    const islands = await alerts.listener(place, { data: quiet, timeZone: 'Atlantic/Canary' });
    await alerts.sighting(place);

    await alerts.run(new Date('2027-01-11T22:30:00Z'));

    expect(alerts.heard(peninsula)).toEqual([]);
    expect(alerts.heard(islands)).toHaveLength(1);
  });

  it.each([
    ['loses an hour', '2027-03-27T23:00:00Z', '2027-03-28T05:59:00Z', '2027-03-28T06:00:00Z'],
    ['gains an hour', '2027-10-30T22:00:00Z', '2027-10-31T06:59:00Z', '2027-10-31T07:00:00Z'],
  ])('should end at eight on the night that %s', async (_case, night, before, end) => {
    const place = somewhere();
    const sleeper = await alerts.listener(place, { data: quiet });
    await alerts.sighting(place);
    await alerts.run(new Date(night));
    await alerts.run(new Date(before));
    expect(alerts.heard(sleeper)).toEqual([]);

    await alerts.run(new Date(end));

    expect(alerts.heard(sleeper)).toHaveLength(1);
  });

  it('should delay what can wait and never a critical message of the owner', async () => {
    // Quiet right now: a critical push has to be confirmed in real time.
    const now = new Date();
    const { minute } = wallClock(now, 'Europe/Madrid');
    const day = 24 * 60;
    const start = (minute + day - 60) % day;
    const end = (minute + 60) % day;
    const place = somewhere();
    const owner = await alerts.listener(place, {
      data: { quietHoursStartMinute: start, quietHoursEndMinute: end },
    });
    const report = await alerts.loss(place);
    await world.prisma.lostReport.update({
      where: { id: report.id },
      data: { ownerUserId: owner.userId },
    });
    const notify = world.app.get<NotificationPort>(NOTIFICATION_PORT);
    await world.prisma.$transaction((tx) =>
      notify.notify(tx, {
        key: 'REPORT_REMINDER',
        recipient: { userId: owner.userId },
        entity: { type: 'LOST_REPORT', id: report.id },
        params: { variant: 'first' },
      }),
    );
    await alerts.sighting(place, { fromReportCode: report.code });

    await alerts.run();
    expect(titles(alerts.heard(owner))).toEqual(['Alguien ha visto a Toby']);
    expect(world.mails.filter((mail) => mail.to.includes(owner.email))).toEqual([]);

    await alerts.run(later(61, now));
    expect(titles(alerts.heard(owner))).toContain('El anuncio de Toby sigue abierto');
  });
});

describe('the list of what happened in one’s zones', () => {
  const listOf = async (person: Person, query = '') => {
    const response = await person.as(person.client.get(`/api/v1/alerts/digest${query}`));
    expect([response.status, response.body]).toEqual([200, expect.anything()]);
    return response.body as { data: ZoneAlert[]; meta: { nextCursor: string | null } };
  };

  it('should show each thing as it stands now, in pages', async () => {
    const place = somewhere();
    const neighbour = await alerts.listener(place);
    const report = await alerts.loss(place);
    await alerts.run();
    await alerts.sighting(place);
    await alerts.run(later(20));
    await world.prisma.lostReport.update({
      where: { id: report.id },
      data: { status: 'CLOSED', closedAt: new Date(), closeReason: 'FOUND' },
    });

    const first = await listOf(neighbour, '?limit=1');
    const second = await listOf(neighbour, `?limit=1&cursor=${first.meta.nextCursor}`);

    expect(first.data).toMatchObject([{ type: 'SIGHTING', state: 'CURRENT', zoneName: 'Casa' }]);
    expect(second.data).toMatchObject([{ type: 'REPORT', code: report.code, state: 'FOUND' }]);
    expect(second.meta.nextCursor).toBeNull();
    expect((await listOf(neighbour, `?since=${later(60).toISOString()}`)).data).toEqual([]);
    expect((await listOf(await world.person())).data).toEqual([]);
  });
});

describe('the rounds of every few seconds', () => {
  it('should do nothing for an account that is being deleted', async () => {
    const place = somewhere();
    const leaving = await alerts.listener(place);
    await alerts.sighting(place);
    await world.app.get(ZoneFanout).run();
    await world.prisma.user.update({
      where: { id: leaving.userId },
      data: { status: 'DELETED', email: null, deletedAt: new Date() },
    });

    await alerts.run();

    expect(alerts.heard(leaving)).toEqual([]);
    expect(
      await world.prisma.notification.count({ where: { recipientUserId: leaving.userId } }),
    ).toBe(0);
  });

  it('should not overlap, and wait for the round in progress when stopping', async () => {
    const place = somewhere();
    const neighbour = await alerts.listener(place);
    await alerts.sighting(place);
    const loop = world.app.get(ZoneAlertLoop);

    const first = loop.tick();
    await loop.tick();
    await loop.onModuleDestroy();
    await first;

    expect(await world.prisma.zoneAlert.count({ where: { userId: neighbour.userId } })).toBe(1);
  });
});
