// A tap on a notification: what it opens, for whom, and what it says when things
// have changed since.
import type { NotificationDestination } from '@huellas/shared';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPushApp } from '../push/testing/app.js';
import type { Person, PushApp } from '../push/testing/app.js';
import { alertsOf } from './testing/alerts.js';
import type { Alerts, Listener, Point } from './testing/alerts.js';

let world: PushApp;
let alerts: Alerts;
let places = 0;
const somewhere = (): Point => ({ lat: 38.1 + 0.12 * ++places, lng: -4.5 });
const later = (minutes: number) => new Date(Date.now() + minutes * 60_000);

beforeAll(async () => {
  world = await createPushApp('destinations');
  alerts = alertsOf(world);
});
afterAll(() => world.close());

const path = (id: string) => `/api/v1/notifications/${id}`;
const tap = async (person: Person, id: string) => {
  const response = await person.as(person.client.get(path(id))).expect(200);
  return (response.body as { data: NotificationDestination }).data;
};
const last = (person: Listener) => alerts.heard(person).at(-1)!.notificationId;
const close = (reportId: string) =>
  world.prisma.lostReport.update({
    where: { id: reportId },
    data: { status: 'CLOSED', closedAt: new Date(), closeReason: 'FOUND' },
  });

/** An owner with a subscribed browser, a report and a sighting linked to it. */
async function linkedPair() {
  const place = somewhere();
  const owner = await alerts.listener(somewhere());
  const report = await alerts.loss(place);
  await world.prisma.lostReport.update({
    where: { id: report.id },
    data: { ownerUserId: owner.userId },
  });
  const { sighting } = await alerts.sighting(place, { fromReportCode: report.code });
  await alerts.run();
  return { owner, report, sighting, notificationId: last(owner) };
}

describe('tapping the alert of a zone', () => {
  it('should open the report, and say how it stands once it has closed', async () => {
    const place = somewhere();
    const neighbour = await alerts.listener(place);
    const report = await alerts.loss(place);
    await alerts.run();

    expect(await tap(neighbour, last(neighbour))).toEqual({
      key: 'ZONE_NEW_REPORT',
      destination: 'PUBLIC_REPORT',
      state: 'CURRENT',
      reportId: report.id,
      reportCode: report.code,
    });
    await close(report.id);
    expect(await tap(neighbour, last(neighbour))).toMatchObject({ state: 'FOUND' });
  });

  it('should show nothing of a report that was withdrawn', async () => {
    const place = somewhere();
    const neighbour = await alerts.listener(place);
    const report = await alerts.loss(place);
    await alerts.run();

    await world.prisma.lostReport.update({
      where: { id: report.id },
      data: { status: 'WITHDRAWN', withdrawnAt: new Date() },
    });

    expect(await tap(neighbour, last(neighbour))).toEqual({
      key: 'ZONE_NEW_REPORT',
      destination: 'PUBLIC_REPORT',
      state: 'UNAVAILABLE',
    });
  });

  it('should open the sighting, or the list when the message was about several', async () => {
    const place = somewhere();
    const neighbour = await alerts.listener(place);
    const { sighting } = await alerts.sighting(place);
    await alerts.run();

    expect(await tap(neighbour, last(neighbour))).toEqual({
      key: 'ZONE_NEW_SIGHTING',
      destination: 'PUBLIC_SIGHTING',
      state: 'CURRENT',
      sightingId: sighting.id,
    });

    await alerts.sighting(place);
    await alerts.sighting(place);
    await alerts.run(later(20));
    expect(await tap(neighbour, last(neighbour))).toMatchObject({
      destination: 'ZONE_DIGEST',
      since: expect.any(String) as string,
    });
  });

  it('should be of no use to anybody else', async () => {
    const place = somewhere();
    const neighbour = await alerts.listener(place);
    await alerts.sighting(place);
    await alerts.run();
    const other = await world.person();
    const id = last(neighbour);

    await other.as(other.client.get(path(id))).expect(404);
    await other.as(other.client.post(`${path(id)}/opened`)).expect(404);
    await other.client.get(path(id)).expect(401);
    await other.as(other.client.get(path(randomUUID()))).expect(404);
    await other.as(other.client.get(path('nonsense'))).expect(400);
  });

  it('should record the tap', async () => {
    const place = somewhere();
    const neighbour = await alerts.listener(place);
    await alerts.sighting(place);
    await alerts.run();
    const id = last(neighbour);

    await neighbour.as(neighbour.client.post(`${path(id)}/opened`)).expect(204);

    expect(await world.prisma.notification.findUniqueOrThrow({ where: { id } })).toMatchObject({
      status: 'OPENED',
    });
  });
});

describe('tapping the message about a sighting linked to one’s report', () => {
  it('should open the pair, ready to decide', async () => {
    const { owner, report, sighting, notificationId } = await linkedPair();

    expect(await tap(owner, notificationId)).toMatchObject({
      key: 'SIGHTING_LINKED',
      destination: 'MATCHED_SIGHTING',
      state: 'CURRENT',
      reportId: report.id,
      sightingId: sighting.id,
      matchId: expect.any(String) as string,
    });
  });

  it.each([
    ['ACCEPTED', 'CONFIRMED'],
    ['REJECTED', 'DECIDED'],
    ['BLOCKED', 'CONFIRMED_ELSEWHERE'],
  ] as const)('should say when the pair is %s', async (status, state) => {
    const { owner, sighting, notificationId } = await linkedPair();
    await world.prisma.match.updateMany({
      where: { sightingId: sighting.id },
      data: { status, ...(status === 'BLOCKED' && { statusBeforeBlock: 'PENDING' }) },
    });

    expect(await tap(owner, notificationId)).toMatchObject({ state });
  });

  it('should say that the report has closed, or that the sighting is gone', async () => {
    const closed = await linkedPair();
    await close(closed.report.id);
    const gone = await linkedPair();
    await world.prisma.sighting.update({
      where: { id: gone.sighting.id },
      data: { status: 'WITHDRAWN', withdrawnAt: new Date(), statusBeforeWithdrawal: 'ACTIVE' },
    });

    expect(await tap(closed.owner, closed.notificationId)).toMatchObject({ state: 'FOUND' });
    expect(await tap(gone.owner, gone.notificationId)).toEqual({
      key: 'SIGHTING_LINKED',
      destination: 'MATCHED_SIGHTING',
      state: 'UNAVAILABLE',
    });
  });
});
