// What is deleted and when, following one report and three sightings from their
// publication to the end. Nothing is backdated: the clock moves and the clocks of
// every module do each step.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { DISK_PROBE } from '../../src/system-flags/spend.config.js';
import { createWorld, dataOf, errorOf, picture } from '../journeys/world.js';
import type { Person, World } from '../journeys/world.js';
import { anEmail, publish } from '../privacy/journey-kit.js';
import type { Seen } from '../privacy/journey-kit.js';
import { keep, linkReport, reportRow, round, setClock, sightingRow, tokenIn } from './kit.js';

let world: World;
let anybody: Person;
let owner: Person;
let report: { id: string; code: string };
let link: string;
/** Linked to the report: one was only seen, somebody has the other. */
let linked: Seen;
let held: Seen;
/** On its own from start to finish. */
let loose: Seen;

async function see(extra: object = {}): Promise<Seen> {
  const person = world.person('finder');
  const response = await person.report(
    {
      species: 'DOG',
      inCustody: false,
      location: { lat: 38.91612, lng: -6.34366, source: 'DEVICE' },
      occurredAt: new Date().toISOString(),
      contact: { email: anEmail() },
      ...extra,
    },
    await picture(),
  );
  const data = dataOf<{ sighting: { id: string }; sightingToken: string }>(response);
  return { person, id: data.sighting.id, token: data.sightingToken };
}

/** Lets the clocks see that day, at noon in Madrid. */
const on = (day: string) => {
  setClock(`${day}T12:00:00+01:00`);
  return round(world);
};

const kept = async (seen: Seen) => ({
  contact: await world.prisma.sightingContact.count({ where: { sightingId: seen.id } }),
  photos: await world.prisma.photo.count({ where: { sightingId: seen.id } }),
  page: (await anybody.get(`/public/sightings/${seen.id}`)).status,
  status: (await sightingRow(world, seen.id)).status,
});
const reportPhotos = () => world.prisma.photo.count({ where: { lostReportId: report.id } });

beforeAll(async () => {
  setClock('2027-01-01T10:00:00+01:00');
  // Room to spare on the disk, whatever the machine running this has.
  world = await createWorld('clock_retention', [
    [DISK_PROBE, () => Promise.resolve({ used: 1, capacity: 100 })],
  ]);
  anybody = world.person('anybody');
  owner = await world.person('owner').signUp();
  report = await publish(owner);
  linked = await see();
  held = await see({ inCustody: true, currentLocation: 'HOME' });
  loose = await see({ species: 'CAT' });
  await linkReport(linked, report.code);
  await linkReport(held, report.code);
  await world.deliver();
});

afterAll(async () => {
  vi.useRealTimers();
  await world.close();
});

describe('from the publication to the last deletion', () => {
  it('should put away after fifteen days what nobody claimed', async () => {
    await on('2027-01-17');

    expect((await kept(loose)).status).toBe('ARCHIVED');
    expect((await kept(linked)).status).toBe('ACTIVE');
  });

  it('should delete its contact thirty days later, and keep its link', async () => {
    await on('2027-02-15');
    expect((await kept(loose)).contact).toBe(1);

    await on('2027-02-17');

    expect(await kept(loose)).toMatchObject({ contact: 0, photos: 1, page: 200 });
    expect(
      await world.prisma.magicLink.count({ where: { sightingId: loose.id, revokedAt: null } }),
    ).toBe(0);
  });

  it('should put the report away at ninety days, with what was linked to it', async () => {
    await on('2027-03-03');
    // The one somebody has is not asked about while the report holds it.
    expect((await kept(held)).status).toBe('ACTIVE');

    const mails = await on('2027-04-02');

    expect((await reportRow(world, report.id)).status).toBe('ARCHIVED');
    link = tokenIn(mails, 'r');
    expect((await kept(linked)).status).toBe('ARCHIVED');
    expect((await kept(held)).status).toBe('ARCHIVED');
  });

  it('should keep the contacts and photos while the report can come back', async () => {
    await on('2027-12-31');

    expect(await kept(linked)).toEqual({ contact: 1, photos: 1, page: 200, status: 'ARCHIVED' });
    expect(await reportPhotos()).toBe(1);
  });

  it('should delete photos and drop the link a year after each was put away', async () => {
    await on('2028-01-18');
    expect(await kept(loose)).toMatchObject({ photos: 0, page: 404 });
    expect(await kept(held)).toMatchObject({ photos: 1, page: 200 });

    await on('2028-03-31');
    expect((await kept(held)).contact).toBe(1);
    await on('2028-04-04');

    expect(await reportPhotos()).toBe(0);
    expect(await kept(held)).toMatchObject({ photos: 0, page: 404, contact: 1 });
  });

  it('should not bring it back once the year is over', async () => {
    const refused = await keep(anybody, link).expect(409);

    expect(errorOf(refused).code).toBe('REPORT_CANNOT_REOPEN');
  });

  it('should delete the last contacts a month after that', async () => {
    await on('2028-05-01');
    expect((await kept(linked)).contact).toBe(1);

    await on('2028-05-04');

    expect((await kept(linked)).contact).toBe(0);
    expect((await kept(held)).contact).toBe(0);
    // What happened stays on record.
    expect((await reportRow(world, report.id)).status).toBe('ARCHIVED');
  });
});
