// The days of a sighting: fifteen for "I saw it", sixty for "I have it", then a
// question with a week to answer, asked again as long as somebody answers.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createWorld, dataOf, errorOf, summary } from '../journeys/world.js';
import type { Person, World } from '../journeys/world.js';
import { accept, anEmail, nextPhone, publish, sighting } from '../privacy/journey-kit.js';
import type { Seen } from '../privacy/journey-kit.js';
import {
  asSighter,
  days,
  DAY_MS,
  linkReport,
  round,
  setClock,
  sightingRow,
  tokenIn,
  wait,
} from './kit.js';

const CANARY = { lat: 28.4636, lng: -16.2518 };
const HELD = { inCustody: true, currentLocation: 'HOME' };

let world: World;
let anybody: Person;

beforeAll(async () => {
  setClock('2027-03-01T10:00:00+01:00');
  world = await createWorld('clock_sightings');
  anybody = world.person('anybody');
});

afterAll(async () => {
  vi.useRealTimers();
  await world.close();
});

const custody = (contact: { email?: string; phone?: string }, account?: Person) =>
  sighting(world, contact, { extra: HELD, account });
const statusOf = async (seen: Seen) => (await sightingRow(world, seen.id)).status;
const authorView = async (seen: Seen, token = seen.token) =>
  dataOf<{ expiresOn: string | null }>(
    await asSighter(anybody.get(`/sightings/${seen.id}`), token).expect(200),
  );
/** Opens the link of an email, as the web application does before any tap. */
const open = async (token: string) =>
  dataOf<{ sightingToken: string }>(
    await anybody.post('/auth/sighting-link/exchange').send({ token }).expect(200),
  ).sightingToken;
const renew = (seen: Seen, token: string) =>
  asSighter(anybody.post(`/sightings/${seen.id}/renew`), token);

describe('whoever has the animal', () => {
  let held: Seen;
  let link: string;

  it('should be asked after sixty days of the calendar, with a week to answer', async () => {
    setClock('2027-03-01T10:00:00+01:00');
    held = await custody({ email: anEmail() });
    await world.deliver();
    expect((await authorView(held)).expiresOn).toBe('2027-04-30');

    setClock('2027-04-30T09:59:00+02:00');
    expect(await round(world)).toEqual([]);
    setClock('2027-04-30T10:00:00+02:00');
    const asked = await round(world);

    expect(asked.map(({ key }) => key)).toEqual(['CUSTODY_CHECK']);
    link = tokenIn(asked, 's');
    expect(await round(world)).toEqual([]);
  });

  it('should change nothing when the link is opened, and renew when they say so', async () => {
    days(6);
    const session = await open(link);
    expect((await authorView(held, session)).expiresOn).toBe('2027-05-07');
    expect((await sightingRow(world, held.id)).custodyCheckSentAt).not.toBeNull();

    await renew(held, session).expect(200);

    expect(await sightingRow(world, held.id)).toMatchObject({
      status: 'ACTIVE',
      custodyCheckSentAt: null,
      expiryAnchorAt: new Date(),
    });
    days(2);
    await round(world);
    expect(await statusOf(held)).toBe('ACTIVE');
  });

  it('should be asked again sixty days later, for as long as they answer', async () => {
    for (let times = 0; times < 3; times += 1) {
      const anchor = (await sightingRow(world, held.id)).expiryAnchorAt;
      setClock(anchor.getTime() + 61 * DAY_MS);
      const asked = await round(world);
      expect(asked.map(({ key }) => key)).toEqual(['CUSTODY_CHECK']);
      link = tokenIn(asked, 's');
      await renew(held, await open(link)).expect(200);
    }
    expect(await statusOf(held)).toBe('ACTIVE');
  });

  it('should be put away after a week of silence, and the link say so', async () => {
    days(60);
    expect((await round(world)).map(({ key }) => key)).toEqual(['CUSTODY_CHECK']);
    wait(7 * DAY_MS - 60_000);
    await round(world);
    expect(await statusOf(held)).toBe('ACTIVE');

    wait(2 * 60_000);
    await round(world);

    expect(await statusOf(held)).toBe('ARCHIVED');
    const refused = await anybody
      .post('/auth/sighting-link/exchange')
      .send({ token: link })
      .expect(400);
    expect(errorOf(refused)).toMatchObject({ code: 'LINK_EXPIRED' });
  });

  it('should not count the week before the question has left', async () => {
    const waiting = await custody({ email: anEmail() });
    await world.deliver();
    days(60);
    await world.runClocks(new Date());

    // The messages did not go out for eight days.
    days(8);
    await world.runClocks(new Date());
    expect(await statusOf(waiting)).toBe('ACTIVE');

    expect((await world.deliver()).map(({ key }) => key)).toEqual(['CUSTODY_CHECK']);
    days(7);
    await world.runClocks(new Date());
    expect(await statusOf(waiting)).toBe('ARCHIVED');
  });

  it('should be asked at their account when that is how they can be reached', async () => {
    const vera = await world.person('vera').signUp();
    const own = await custody({ phone: nextPhone() }, vera);
    days(60);

    const [mail] = await round(world);

    expect(mail).toMatchObject({ key: 'CUSTODY_CHECK', to: 'vera' });
    // Signed in, the message leads into the application.
    expect(mail!.text).toContain('/n/');
    await vera.post(`/sightings/${own.id}/renew`).expect(200);
    await vera.post(`/sightings/${own.id}/close`).expect(200);
  });

  it('should be put away without a question when only a phone was left', async () => {
    const silent = await custody({ phone: nextPhone() });
    days(60);

    expect(await round(world)).toEqual([]);

    expect(await statusOf(silent)).toBe('ARCHIVED');
  });

  it('should not be asked while a person’s link holds the sighting, and then be asked', async () => {
    const owner = await world.person('owner').signUp();
    const report = await publish(owner);
    const linked = await custody({ email: anEmail() });
    await linkReport(linked, report.code);
    await world.deliver();
    days(61);

    expect((await round(world)).map(({ key }) => key)).not.toContain('CUSTODY_CHECK');
    await owner.post(`/lost-reports/${report.id}/close`).send({ reason: 'OTHER' }).expect(200);
    await world.deliver();
    // It was put away with the report: closing does not leave it loose.
    expect(await statusOf(linked)).toBe('ARCHIVED');
  });

  it('should only let whoever has the animal renew, and only while it is live', async () => {
    const seen = await sighting(world, { email: anEmail() });
    expect(errorOf(await renew(seen, seen.token).expect(409)).code).toBe('INVALID_TRANSITION');
    const gone = await custody({ email: anEmail() });
    await asSighter(anybody.post(`/sightings/${gone.id}/close`), gone.token).expect(200);
    expect(errorOf(await renew(gone, gone.token).expect(409)).code).toBe('SIGHTING_NOT_ACTIVE');
    await renew(seen, gone.token).expect(404);
  });
});

describe('a sighting that was only seen', () => {
  it('should wait while an owner is asking for the contact, and not beyond', async () => {
    const owner = await world.person('asker').signUp();
    const report = await publish(owner);
    const first = await sighting(world, { email: anEmail() });
    await accept(owner, report.id, first.id);
    // The second contact of the month has to be asked for, on the fourteenth day.
    const second = await sighting(world, { email: anEmail() });
    days(14);
    expect((await accept(owner, report.id, second.id)).match).toMatchObject({
      contactRequest: { state: 'WAITING' },
    });
    await world.deliver();

    days(2);
    await world.runClocks(new Date());
    expect(await statusOf(second)).toBe('ACTIVE');

    days(6);
    await world.runClocks(new Date());
    expect(await statusOf(second)).toBe('ARCHIVED');
  });
});

describe('a person in the Canary Islands', () => {
  it('should count the days of Madrid and keep the quiet of their own night', async () => {
    setClock('2027-03-05T08:30:00+01:00');
    const owner = await world.person('canaria').signUp();
    await owner
      .patch('/me')
      .send({ quietHours: { startMinute: 23 * 60, endMinute: 8 * 60 } })
      .expect(200);
    await world.prisma.deviceSession.updateMany({ data: { timeZone: 'Atlantic/Canary' } });
    await publish(owner, { place: CANARY });
    await world.deliver();

    // 08:30 in Madrid, after the change of clocks: 07:30 on the islands.
    setClock('2027-04-04T08:30:00+02:00');
    await world.runClocks(new Date());
    expect((await world.deliver()).map(({ key }) => key)).not.toContain('REPORT_REMINDER');

    setClock('2027-04-04T09:00:00+02:00');
    expect(summary(await world.deliver(new Date()))).toContain('REPORT_REMINDER → canaria');
  });
});
