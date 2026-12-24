// What somebody can learn by drawing and moving zones: nothing that the public page
// of a report does not already say.
import { distanceMeters, publicPoint } from '@huellas/shared';
import type { ZoneAlert } from '@huellas/shared';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPushApp } from '../push/testing/app.js';
import type { PushApp } from '../push/testing/app.js';
import { alertsOf, north } from './testing/alerts.js';
import type { Alerts, Point } from './testing/alerts.js';

let world: PushApp;
let alerts: Alerts;

beforeAll(async () => {
  world = await createPushApp('probing');
  alerts = alertsOf(world);
});
afterAll(() => world.close());

const RADIUS = 500;

/** Zones of the narrowest radius, all around a place, each of an account of its own. */
async function probes(around: Point): Promise<Map<string, Point>> {
  const zones = new Map<string, Point>();
  for (let bearing = 0; bearing < 360; bearing += 30) {
    for (const away of [0.0025, 0.004, 0.0046, 0.0055, 0.007]) {
      const angle = (bearing * Math.PI) / 180;
      zones.set(randomUUID(), {
        lat: around.lat + away * Math.cos(angle),
        lng: around.lng + away * Math.sin(angle),
      });
    }
  }
  await world.prisma.user.createMany({
    data: [...zones.keys()].map((id) => ({ id, email: `probe-${id}@example.test` })),
  });
  await world.prisma.alertZone.createMany({
    data: [...zones].map(([userId, centre]) => ({
      userId,
      slot: 1,
      name: 'Probe',
      ...centre,
      radiusMeters: RADIUS,
    })),
  });
  return zones;
}

const alertedBy = async (reportId: string) =>
  (await world.prisma.zoneAlert.findMany({ where: { lostReportId: reportId } }))
    .map((alert) => alert.userId)
    .sort();

describe('probing with zones', () => {
  it('should not tell apart two places of one published cell, however many zones', async () => {
    const centre = publicPoint({ lat: 38.45, lng: -5.2 });
    const [one, two] = [north(centre, 0.0015), north(centre, -0.0015)];
    expect(publicPoint(two)).toEqual(publicPoint(one));
    const zones = await probes(centre);

    const first = await alerts.loss(one);
    const second = await alerts.loss(two);
    await alerts.run();

    const reached = await alertedBy(first.id);
    expect(await alertedBy(second.id)).toEqual(reached);
    // Exactly the zones that hold the published point, known to anybody.
    const holding = [...zones]
      .filter(([, place]) => distanceMeters(place, publicPoint(one)) <= RADIUS)
      .map(([userId]) => userId)
      .sort();
    expect(reached).toEqual(holding);
    expect(reached.length).toBeGreaterThan(0);
    expect(reached.length).toBeLessThan(zones.size);
  });

  it('should learn nothing by drawing or moving a zone afterwards', async () => {
    const place = { lat: 38.6, lng: -5.2 };
    await alerts.loss(place);
    await alerts.sighting(place);
    await alerts.run();
    const prober = await alerts.listener(north(place, 1));

    const zone = await alerts.zone(prober, 'Work', place);
    for (const location of [north(place, 0.001), north(place, -0.001), place]) {
      await prober
        .as(prober.client.patch(`/api/v1/alert-zones/${zone.id}`))
        .send({ location, radiusMeters: 500 })
        .expect(200);
      await alerts.run();
    }

    expect(alerts.heard(prober)).toEqual([]);
    const listed = await prober.as(prober.client.get('/api/v1/alerts/digest')).expect(200);
    expect((listed.body as { data: ZoneAlert[] }).data).toEqual([]);
  });

  it('should get the same answer to a publication whoever is listening', async () => {
    const quiet = await alerts.loss({ lat: 38.75, lng: -5.2 });
    await alerts.listener({ lat: 38.9, lng: -5.2 });
    const heard = await alerts.loss({ lat: 38.9, lng: -5.2 });
    await alerts.run();

    expect(Object.keys(heard).sort()).toEqual(Object.keys(quiet).sort());
    expect(JSON.stringify(heard)).not.toContain('Casa');
  });
});
