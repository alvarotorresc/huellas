// The life of a report nobody says anything about: two reminders, then it is put
// away, and one tap from the email keeps it or brings it back. The clock of the
// application moves; nothing in the database is touched to make time pass.
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { ZoneAlertLoop } from '../../src/digest/zone-alerts.loop.js';
import { createWorld, dataOf, errorOf, summary } from '../journeys/world.js';
import type { Person, World } from '../journeys/world.js';
import { nextPhone, PLACE, publish, sighting } from '../privacy/journey-kit.js';
import type { Seen } from '../privacy/journey-kit.js';
import {
  days,
  keep,
  linkReport,
  linkView,
  reportRow,
  round,
  setClock,
  sightingRow,
  tokenIn,
} from './kit.js';

const PUBLISHED = '2027-03-01T10:00:00+01:00';

let world: World;
let marta: Person;
let neighbour: Person;
let anybody: Person;
let toby: { id: string; code: string };
let linked: Seen;
let loose: Seen;
let link: string;

const phone = nextPhone();
const anEmail = () => ({ email: `finder-${randomUUID()}@example.test` });
const zoneAlerts = () => world.prisma.zoneAlert.count({ where: { lostReportId: toby.id } });
const hearZones = () => world.app.get(ZoneAlertLoop).run(new Date());

beforeAll(async () => {
  setClock(PUBLISHED);
  world = await createWorld('clock_reports');
  marta = world.person('marta');
  neighbour = world.person('neighbour');
  anybody = world.person('anybody');
  await marta.signUp();
  await neighbour.signUp();
  await neighbour
    .post('/alert-zones')
    .set('Idempotency-Key', randomUUID())
    .send({
      name: 'Casa',
      location: PLACE,
      radiusMeters: 2000,
      notifyReports: true,
      notifySightings: false,
    })
    .expect(201);
  toby = await publish(marta, { phone });
  linked = await sighting(world, anEmail());
  await linkReport(linked, toby.code);
  // Only the matching has put these two together: nobody has looked at it.
  loose = await sighting(world, anEmail());
  await hearZones();
  await world.deliver(new Date(Date.now() + 5 * 60 * 1000));
});

afterAll(async () => {
  vi.useRealTimers();
  await world.close();
});

describe('a report nobody says anything about', () => {
  it('should not let a suggestion hold a sighting that a person linked would', async () => {
    setClock('2027-03-16T09:59:00+01:00');
    await round(world);
    expect((await sightingRow(world, loose.id)).status).toBe('ACTIVE');

    setClock('2027-03-16T10:00:00+01:00');
    await round(world);

    expect((await sightingRow(world, loose.id)).status).toBe('ARCHIVED');
    expect((await sightingRow(world, linked.id)).status).toBe('ACTIVE');
  });

  it('should ask after thirty days of the calendar, across the change of clocks', async () => {
    // Thirty times twenty-four hours would be an hour later.
    setClock('2027-03-31T09:59:00+02:00');
    expect(await round(world)).toEqual([]);

    setClock('2027-03-31T10:00:00+02:00');
    const mails = await round(world);

    expect(summary(mails)).toEqual(['REPORT_REMINDER → marta']);
    expect(mails[0]!.subject).toBe('El anuncio de Toby sigue abierto');
    link = tokenIn(mails, 'r');
    expect(await round(world)).toEqual([]);
    expect((await reportRow(world, toby.id)).reminderCount).toBe(1);
  });

  it('should change nothing when the link is only opened', async () => {
    expect(await linkView(anybody, link)).toMatchObject({ status: 'OPEN', action: 'RENEW' });

    expect(await reportRow(world, toby.id)).toMatchObject({ reminderCount: 1, renewedAt: null });
  });

  it('should renew with one tap, without signing in', async () => {
    days(2);

    await keep(anybody, link).expect(200);

    expect(await reportRow(world, toby.id)).toMatchObject({
      reminderCount: 0,
      renewedAt: new Date(),
    });
  });

  it('should count from the renewal, warn on the second and put it away on the third', async () => {
    // Renewed on the 2nd of April at 10:00.
    setClock('2027-05-02T09:59:00+02:00');
    expect(await round(world)).toEqual([]);
    setClock('2027-05-02T10:00:00+02:00');
    expect(summary(await round(world))).toEqual(['REPORT_REMINDER → marta']);

    setClock('2027-06-01T10:00:00+02:00');
    const [second] = await round(world);
    expect(second!.subject).toBe('El anuncio de Toby sigue aquí');
    expect(second!.text).toContain('lo quitaremos del mapa');

    setClock('2027-07-01T09:59:00+02:00');
    expect(await round(world)).toEqual([]);
    setClock('2027-07-01T10:00:00+02:00');
    const archived = await round(world);

    expect(summary(archived)).toEqual(['REPORT_ARCHIVED → marta']);
    link = tokenIn(archived, 'r');
    const report = await reportRow(world, toby.id);
    expect(report).toMatchObject({ status: 'ARCHIVED', animal: { status: 'UNRESOLVED' } });
    expect(await sightingRow(world, linked.id)).toMatchObject({
      status: 'ARCHIVED',
      archivedAt: report.archivedAt,
    });
    await anybody.get(`/public/lost-reports/${toby.code}`).expect(404);
    expect(await round(world)).toEqual([]);
  });

  it('should remember who heard about it through a zone while it can come back', async () => {
    expect(await zoneAlerts()).toBe(1);
  });

  it('should bring it back with one tap, its sightings with it', async () => {
    days(20);
    expect(await linkView(anybody, link)).toMatchObject({ status: 'ARCHIVED', action: 'REOPEN' });
    expect((await reportRow(world, toby.id)).status).toBe('ARCHIVED');

    const response = await keep(anybody, link).expect(200);

    expect(dataOf(response)).toMatchObject({ status: 'OPEN', action: 'RENEW', name: 'Toby' });
    expect(await reportRow(world, toby.id)).toMatchObject({
      status: 'OPEN',
      archivedAt: null,
      reminderCount: 0,
      animal: { status: 'LOST' },
    });
    expect((await sightingRow(world, linked.id)).status).toBe('ACTIVE');
    // It had expired on its own, long before the report was put away.
    expect((await sightingRow(world, loose.id)).status).toBe('ARCHIVED');
    await anybody.get(`/public/lost-reports/${toby.code}`).expect(200);
    const asked = await anybody
      .post(`/public/lost-reports/${toby.code}/phone`)
      .send({ captcha: await anybody.solvedCaptcha() })
      .expect(200);
    expect(dataOf<{ phone: string }>(asked).phone).toBe(phone);
  });

  it('should not tell the zone about it a second time', async () => {
    await hearZones();

    expect(await zoneAlerts()).toBe(1);
  });

  it('should do nothing from a link once the report is closed, and forget it later', async () => {
    await marta.post(`/lost-reports/${toby.id}/close`).send({ reason: 'FOUND' }).expect(200);

    expect(await linkView(anybody, link)).toMatchObject({ status: 'CLOSED', action: null });
    expect(errorOf(await keep(anybody, link).expect(409)).code).toBe('REPORT_NOT_OPEN');

    days(91);
    const gone = await keep(anybody, link).expect(400);
    expect(errorOf(gone).code).toBe('LINK_EXPIRED');
  });
});
