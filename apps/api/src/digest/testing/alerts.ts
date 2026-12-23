// What the tests of zone alerts do over and over: draw zones, publish at a given
// place, and run the alerts and the dispatcher as if it were a given moment.
import { randomUUID } from 'node:crypto';
import type { AlertZone, CreatedSighting, OwnerLostReport } from '@huellas/shared';
import { publishedReport } from '../../common/testing/reports-fixtures.js';
import type { Person as Reporter } from '../../common/testing/reports-app.js';
import type { Person, PushApp } from '../../push/testing/app.js';
import { ZoneAlertLoop } from '../zone-alerts.loop.js';

export interface Point {
  lat: number;
  lng: number;
}

/** Degrees north of a place, about 111 m for each thousandth. */
export const north = ({ lat, lng }: Point, degrees: number): Point => ({ lat: lat + degrees, lng });

export interface Listener extends Person {
  browser: Awaited<ReturnType<PushApp['subscribe']>>;
}

export interface Heard {
  title: string;
  body: string;
  notificationId: string;
  token: string;
}

export function alertsOf(world: PushApp) {
  const zone = async (person: Person, name: string, location: Point, changes: object = {}) => {
    const response = await person
      .as(person.client.post('/api/v1/alert-zones'))
      .set('Idempotency-Key', randomUUID())
      .send({
        name,
        location,
        radiusMeters: 2000,
        notifyReports: true,
        notifySightings: true,
        ...changes,
      })
      .expect(201);
    return (response.body as { data: AlertZone }).data;
  };

  /** Somebody with a subscribed browser and a zone called "Casa" at `location`. */
  const listener = async (location: Point, options: Parameters<PushApp['person']>[0] = {}) => {
    const person = await world.person(options);
    const browser = await world.subscribe(person);
    await zone(person, 'Casa', location);
    return { ...person, browser } satisfies Listener;
  };

  return {
    zone,
    listener,

    async loss(at: Point, name = 'Toby'): Promise<OwnerLostReport> {
      // The fixtures only use what a person of this harness has too.
      return publishedReport(
        (await world.person()) as unknown as Reporter,
        { location: { ...at, source: 'DEVICE' } },
        { animal: { species: 'DOG', name } },
      );
    },

    async sighting(at: Point, changes: object = {}, author?: Person): Promise<CreatedSighting> {
      const person = author ?? (await world.person());
      const response = await person
        .as(person.client.post('/api/v1/sightings'))
        .set('Idempotency-Key', randomUUID())
        .field(
          'data',
          JSON.stringify({
            species: 'DOG',
            inCustody: false,
            location: { ...at, source: 'DEVICE' },
            occurredAt: new Date(Date.now() - 60_000).toISOString(),
            ...changes,
          }),
        )
        .expect(201);
      return (response.body as { data: CreatedSighting }).data;
    },

    /** Works out and sends what is due at `now`. */
    async run(now = new Date()) {
      await world.app.get(ZoneAlertLoop).run(now);
      // A message queued now is due a moment after `now`, and one round handles a
      // batch: go on until nothing is left.
      const due = new Date(now.getTime() + 1000);
      while ((await world.dispatch(due)) > 0);
    },

    /** What has reached the browser of a listener, in order. */
    heard({ browser }: Listener): Heard[] {
      return world.push.web
        .filter((request) => browser.endpoint.endsWith(request.path))
        .map((request) => browser.read(request.body) as unknown as Heard);
    },
  };
}
export type Alerts = ReturnType<typeof alertsOf>;
