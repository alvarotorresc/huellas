// A week of Pedro, who helps: three zones, quiet nights, a few alerts a day, a
// report he keeps an eye on and, on Thursday, the dog of that report. Only the push
// services and the mail are stand-ins. The clock is told what day it is.
import type { NotificationDestination, SavedReportDto } from '@huellas/shared';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Person as Reporter } from '../../src/common/testing/reports-app.js';
import { dataOf, publishedReport } from '../../src/common/testing/reports-fixtures.js';
import { alertsOf, north } from '../../src/digest/testing/alerts.js';
import type { Alerts, Heard, Listener, Point } from '../../src/digest/testing/alerts.js';
import { createPushApp } from '../../src/push/testing/app.js';
import type { Person, PushApp } from '../../src/push/testing/app.js';

const HOME: Point = { lat: 37.384317, lng: -6.001523 };
const WORK = north(HOME, 0.012);
const MOTHER = north(HOME, -0.012);

/** Spain in January is an hour ahead of UTC. Monday is the 11th. */
const on = (day: number, hour: number, minute = 0) =>
  new Date(Date.UTC(2027, 0, 10 + day, hour - 1, minute));
const [TUESDAY, WEDNESDAY, THURSDAY, FRIDAY, SATURDAY] = [2, 3, 4, 5, 6];

let world: PushApp;
let alerts: Alerts;
let pedro: Listener;
let marta: Listener;
let nuria: Listener;
let toby: { id: string; code: string };

beforeAll(async () => {
  world = await createPushApp('journey_neighbour_week');
  alerts = alertsOf(world);
  const person = await world.person();
  pedro = { ...person, browser: await world.subscribe(person) };
  const owner = await world.person();
  marta = { ...owner, browser: await world.subscribe(owner) };
  nuria = await alerts.listener(HOME);
}, 60_000);
afterAll(() => world.close());

const titles = (heard: Heard[]) => heard.map(({ title }) => title);
/** What reached Pedro since the last time this was asked. */
let read = 0;
function news(): Heard[] {
  const all = alerts.heard(pedro);
  const fresh = all.slice(read);
  read = all.length;
  return fresh;
}
const tap = async (person: Person, message: Heard) => {
  const path = `/api/v1/notifications/${message.notificationId}`;
  const opened = dataOf<NotificationDestination>(
    await person.as(person.client.get(path)).expect(200),
  );
  await person.as(person.client.post(`${path}/opened`)).expect(204);
  return opened;
};
const savedBy = async (person: Person) =>
  dataOf<SavedReportDto[]>(await person.as(person.client.get('/api/v1/saved-reports')).expect(200));
const report = async (owner: Person, at: Point, name: string) =>
  publishedReport(
    owner as unknown as Reporter,
    { location: { ...at, source: 'DEVICE' } },
    { animal: { species: 'DOG', name } },
  );

describe('a week of a neighbour who helps', () => {
  it('should let him keep three zones, and not a fourth', async () => {
    await alerts.zone(pedro, 'Casa', HOME, { radiusMeters: 2000 });
    await alerts.zone(pedro, 'Trabajo', WORK, { radiusMeters: 1000 });
    await alerts.zone(pedro, 'Madre', MOTHER, { radiusMeters: 1500 });

    const fourth = await pedro
      .as(pedro.client.post('/api/v1/alert-zones'))
      .set('Idempotency-Key', randomUUID())
      .send({
        name: 'Gym',
        location: HOME,
        radiusMeters: 500,
        notifyReports: true,
        notifySightings: true,
      })
      .expect(409);

    expect(fourth.body).toMatchObject({ error: { code: 'ZONE_LIMIT_REACHED' } });
  });

  it('should take one set of quiet hours for all of them', async () => {
    await pedro
      .as(pedro.client.patch('/api/v1/me'))
      .send({ quietHours: { startMinute: 23 * 60, endMinute: 8 * 60 } })
      .expect(200);
  });

  it('should tell him on Tuesday that a dog is lost near home, and let him save it', async () => {
    const published = await report(marta, HOME, 'Toby');
    toby = { id: published.id, code: published.code! };

    await alerts.run(on(TUESDAY, 18, 50));

    const [alert] = news();
    expect(alert).toMatchObject({
      title: 'Toby se ha perdido cerca de ti',
      body: 'En tu zona «Casa». Mira su foto por si te suena.',
    });
    expect(await tap(pedro, alert!)).toMatchObject({
      destination: 'PUBLIC_REPORT',
      state: 'CURRENT',
      reportCode: toby.code,
    });
    await pedro.as(pedro.client.put(`/api/v1/saved-reports/${toby.code}`)).expect(204);
    expect(await savedBy(pedro)).toMatchObject([{ report: { code: toby.code, state: 'OPEN' } }]);
  });

  it('should interrupt him three times at most on Wednesday, for six sightings', async () => {
    const seen = async (hour: number, minute = 0) => {
      await alerts.sighting(HOME);
      await alerts.run(on(WEDNESDAY, hour, minute));
    };
    await seen(10);
    await seen(10, 5);
    await seen(10, 10);
    await alerts.run(on(WEDNESDAY, 10, 15));
    await seen(12);
    await seen(13);
    await seen(14);
    await alerts.run(on(WEDNESDAY, 20));

    const today = news();
    expect(titles(today)).toEqual([
      'Han visto un perro cerca de ti',
      '2 cosas nuevas cerca de ti',
      'Han visto un perro cerca de ti',
    ]);
    // A sighting cannot be saved: there is only sharing it or reporting it.
    const opened = await tap(pedro, today[0]!);
    expect(opened).toMatchObject({ destination: 'PUBLIC_SIGHTING', state: 'CURRENT' });
    await pedro.as(pedro.client.put(`/api/v1/saved-reports/${opened.sightingId}`)).expect(404);
  });

  it('should make no sound at twenty to midnight', async () => {
    await report(await world.person(), HOME, 'Nala');

    await alerts.run(on(WEDNESDAY, 23, 40));

    expect(news()).toEqual([]);
  });

  it('should give him everything held back in one summary at eight', async () => {
    await alerts.run(on(THURSDAY, 8));
    await alerts.run(on(THURSDAY, 8, 1));

    const summary = news();
    expect(summary).toMatchObject([
      {
        title: 'Novedades cerca de ti',
        body: 'Llegaron mientras tenías las alertas en silencio. Perdidos: 1. Vistos: 2. En «Casa».',
      },
    ]);
    expect(await tap(pedro, summary[0]!)).toMatchObject({ destination: 'ZONE_DIGEST' });
  });

  it('should link what he saw to Toby, and tell Marta by email if the push goes unanswered', async () => {
    // Nine o'clock: whoever sets no quiet hours gets what went over the day before.
    await alerts.run(on(THURSDAY, 9));
    const [saved] = await savedBy(pedro);
    // With an account: no captcha, and the email of the account offered as contact.
    const created = await alerts.sighting(
      HOME,
      { fromReportCode: saved!.report.code, contact: { email: pedro.email } },
      pedro,
    );
    expect(created.bornLinked).toBe(true);
    expect(created.sighting.contact).toEqual({ email: pedro.email });

    await world.dispatch(new Date(Date.now() + 1000));

    const [critical] = alerts.heard(marta).slice(-1);
    expect(critical!.title).toBe('Alguien ha visto a Toby');
    const toMarta = () => world.mails.filter((mail) => mail.to.includes(marta.email));
    expect(toMarta()).toEqual([]);
    await world.dispatch(new Date(Date.now() + 4 * 60_000));
    await world.dispatch(new Date(Date.now() + 30 * 60_000));
    expect(toMarta().map((mail) => mail.subject)).toEqual(['Alguien ha visto a Toby']);
    expect(await tap(marta, critical!)).toMatchObject({
      destination: 'MATCHED_SIGHTING',
      state: 'CURRENT',
      sightingId: created.sighting.id,
    });

    await alerts.run(on(THURSDAY, 12));
    expect(news()).toEqual([]);
    expect(titles(alerts.heard(nuria)).at(-1)).toContain('perro');
  });

  it('should tell him once of a loss within two of his zones, naming the closest', async () => {
    await report(await world.person(), north(HOME, 0.009), 'Luna');

    await alerts.run(on(FRIDAY, 11));

    expect(news().map(({ body }) => body)).toEqual([
      'En tu zona «Trabajo». Mira su foto por si te suena.',
    ]);
  });

  it('should thank him on Saturday and mark the saved report when Toby comes home', async () => {
    await marta
      .as(marta.client.post(`/api/v1/lost-reports/${toby.id}/close`))
      .send({ reason: 'FOUND' })
      .expect(200);
    await alerts.run(on(SATURDAY, 12));

    expect(titles(news())).toEqual(['Toby ya está en casa']);
    expect(await savedBy(pedro)).toMatchObject([
      { report: { code: toby.code, name: 'Toby' }, outcome: 'FOUND' },
    ]);
  });

  it('should let him ask for more alerts a day, ten at most', async () => {
    const ask = (zoneAlertDailyCap: number) =>
      pedro.as(pedro.client.patch('/api/v1/me')).send({ zoneAlertDailyCap });

    await ask(11).expect(400);
    await ask(10).expect(200);
  });
});
