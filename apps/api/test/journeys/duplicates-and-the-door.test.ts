// Two neighbours report the same dog without knowing, and both reach her owner, who
// tells them apart by hand. Two others come in from the page of the report with
// something that does not get through the door. And what the matching never offered
// the owner can still link, telling them why it does not fit, unless it is another
// animal altogether. The clock of the application is the only thing moved.
import { randomUUID } from 'node:crypto';
import type {
  AuthorSighting,
  CreatedSighting,
  MatchDecisionResult,
  OwnerLostReport,
  OwnerMatch,
} from '@huellas/shared';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { asSighter, linkReport, setClock } from '../clocks/kit.js';
import { matchOf } from '../privacy/journey-kit.js';
import type { Seen } from '../privacy/journey-kit.js';
import { createWorld, dataOf, errorOf, hoursAgo, picture, summary } from './world.js';
import type { Person, World } from './world.js';

const HOME = { lat: 37.3771, lng: -6.0006 };
const STREET = { lat: 37.3779, lng: -6.001 };
const north = (kilometres: number) => ({ ...HOME, lat: HOME.lat + kilometres / 111 });

const BROWN_DOG = { colors: ['BROWN'], size: 'MEDIUM', collar: 'YES', collarColor: 'RED' };

let world: World;
let carlos: Person;
let kira: OwnerLostReport;

/** Those who saw something, none of them with an account. */
const seen: Record<string, Seen & { created: CreatedSighting }> = {};

async function see(name: string, data: object) {
  const person = world.person(name);
  const response = await person.report(
    {
      species: 'DOG',
      inCustody: false,
      location: { ...STREET, source: 'DEVICE' },
      occurredAt: new Date().toISOString(),
      contact: { email: person.email },
      ...data,
    },
    await picture(),
  );
  expect(response.status).toBe(201);
  const created = dataOf<CreatedSighting>(response);
  seen[name] = { person, id: created.sighting.id, token: created.sightingToken, created };
  return created;
}

const mine = async (name: string) => {
  const { person, id, token } = seen[name]!;
  return dataOf<AuthorSighting>(await asSighter(person.get(`/sightings/${id}`), token).expect(200));
};
const statusOf = async (name: string) =>
  (await world.prisma.sighting.findUniqueOrThrow({ where: { id: seen[name]!.id } })).status;
const propose = (name: string, acknowledgeMismatch?: boolean) =>
  carlos
    .post(`/lost-reports/${kira.id}/matches`)
    .send({ sightingId: seen[name]!.id, acknowledgeMismatch });
const decideOn = async (name: string, status: string) =>
  dataOf<MatchDecisionResult>(
    await carlos
      .post(`/matches/${await matchOf(carlos, kira.id, seen[name]!.id)}/decision`)
      .send({ status })
      .expect(200),
  );
const soon = () => new Date(Date.now() + 3 * 60 * 1000);

beforeAll(async () => {
  // A Saturday at eleven.
  setClock('2027-01-16T11:00:00+01:00');
  world = await createWorld('duplicates');
  carlos = world.person('carlos');
  await carlos.signUp();
  const draft = dataOf<OwnerLostReport>(
    await carlos
      .post('/lost-reports')
      .set('Idempotency-Key', randomUUID())
      .send({ animal: { species: 'DOG', name: 'Kira', ...BROWN_DOG } })
      .expect(201),
  );
  await carlos
    .patch(`/lost-reports/${draft.id}`)
    .send({ location: { ...HOME, source: 'DEVICE' }, lostAt: hoursAgo(20) })
    .expect(200);
  await carlos
    .post(`/lost-reports/${draft.id}/photos`)
    .set('Idempotency-Key', randomUUID())
    .attach('file', await picture(), 'kira.jpg')
    .expect(201);
  kira = dataOf<OwnerLostReport>(
    await carlos
      .post(`/lost-reports/${draft.id}/publish`)
      .set('Idempotency-Key', randomUUID())
      .expect(200),
  );
  await world.deliver();
});

afterAll(async () => {
  vi.useRealTimers();
  await world.close();
});

describe('two neighbours and the same dog', () => {
  it('should keep both sightings, each with its own deadline', async () => {
    await see('ana', { inCustody: true, currentLocation: 'HOME', ...BROWN_DOG });
    await see('bruno', {});

    expect(summary(await world.deliver())).toEqual([
      'SIGHTING_MAGIC_LINK → ana',
      'SIGHTING_MAGIC_LINK → bruno',
    ]);
    // Sixty days for whoever has her, fifteen for whoever saw her.
    expect((await mine('ana')).expiresOn).toBe('2027-03-17');
    expect((await mine('bruno')).expiresOn).toBe('2027-01-31');
  });

  it('should offer the report to both, and tell Carlos once for each', async () => {
    const scoreFor = (name: string) =>
      seen[name]!.created.candidates.find(({ report }) => report.code === kira.code)?.score;
    // Nothing to compare: only near and recent.
    expect(scoreFor('bruno')).toBe(45);
    expect(scoreFor('ana')).toBeGreaterThan(45);

    await linkReport(seen.ana!, kira.code!);
    await linkReport(seen.bruno!, kira.code!);

    expect(summary(await world.deliver(soon()))).toEqual([
      'SIGHTING_LINKED → carlos',
      'SIGHTING_LINKED → carlos',
    ]);
    // Nothing is held by a clock any more: the link of a person holds it.
    expect((await mine('bruno')).expiresOn).toBeNull();
  });

  it('should take Ana’s without touching Bruno’s, and show his as alike', async () => {
    const result = await decideOn('ana', 'ACCEPTED');

    expect(result.contact).toMatchObject({ email: seen.ana!.person.email });
    expect(summary(await world.deliver())).toEqual(['SIGHTING_CONFIRMED → ana']);
    expect(result.similar?.map(({ id }) => id)).toEqual([seen.bruno!.id]);
    expect(Object.keys(result.similar![0]!)).not.toContain('score');
    expect(Object.keys(result.similar![0]!)).not.toContain('distanceBand');
    expect(await statusOf('bruno')).toBe('ACTIVE');
    const other = await carlos.get(`/lost-reports/${kira.id}/matches`).expect(200);
    expect(
      dataOf<OwnerMatch[]>(other).find(({ sighting }) => sighting.id === seen.bruno!.id),
    ).toMatchObject({ status: 'PENDING' });
  });

  it('should discard the other one, which goes on for everybody else', async () => {
    await decideOn('bruno', 'REJECTED');

    expect(await statusOf('bruno')).toBe('ACTIVE');
    expect(await world.deliver()).toEqual([]);
    // Turned down, it is not offered again as alike.
    expect((await decideOn('ana', 'ACCEPTED')).similar).toEqual([]);
  });
});

describe('what does not get through the door', () => {
  it('should not link a cat sent from the page of a dog', async () => {
    const created = await see('diego', { species: 'CAT', fromReportCode: kira.code });

    expect(created).toMatchObject({ bornLinked: false, notLinkedReason: 'SPECIES' });
    expect(created.candidates).toEqual([]);
    expect(summary(await world.deliver(soon()))).toEqual(['SIGHTING_MAGIC_LINK → diego']);
  });

  it('should not link a dog that barely looks like her', async () => {
    const created = await see('elena', {
      location: { ...north(9), source: 'DEVICE' },
      colors: ['BLACK'],
      size: 'MEDIUM',
      collar: 'NO',
      fromReportCode: kira.code,
    });

    expect(created).toMatchObject({ bornLinked: false, notLinkedReason: 'LOW_SCORE' });
    expect(created.candidates).toEqual([]);
    expect(summary(await world.deliver(soon()))).toEqual(['SIGHTING_MAGIC_LINK → elena']);
  });
});

describe('what the owner links by themselves', () => {
  it('should let him link the faint one, telling nobody', async () => {
    const match = dataOf<OwnerMatch>(await propose('elena').expect(200));

    expect(match).toMatchObject({
      origin: 'PROPOSED_BY_OWNER',
      status: 'PENDING',
      fit: { outOfTime: false, outOfRange: false },
    });
    expect(await world.deliver(soon())).toEqual([]);
  });

  it('should explain why a far one does not fit, and link it only once told so', async () => {
    await see('fran', { location: { ...north(30), source: 'DEVICE' }, ...BROWN_DOG });
    await world.deliver();

    const refused = errorOf(await propose('fran').expect(409));
    expect(refused).toMatchObject({
      code: 'DOES_NOT_FIT',
      details: [{ field: 'sightingId', code: 'TOO_FAR' }],
    });
    const match = dataOf<OwnerMatch>(await propose('fran', true).expect(200));

    expect(match).toMatchObject({
      origin: 'PROPOSED_BY_OWNER',
      score: null,
      fit: { outOfRange: true },
    });
    // Asking twice answers the same.
    expect(dataOf<OwnerMatch>(await propose('fran', true).expect(200)).id).toBe(match.id);
    expect(await world.deliver(soon())).toEqual([]);
  });

  it('should never link another species, however sure he is', async () => {
    expect(errorOf(await propose('diego', true).expect(409)).code).toBe('SPECIES_MISMATCH');

    expect(await world.prisma.match.count({ where: { sightingId: seen.diego!.id } })).toBe(0);
  });
});

describe('days later', () => {
  it('should thank whoever helped and leave Bruno’s as it was', async () => {
    setClock('2027-01-19T11:00:00+01:00');
    const resolvingMatchId = await matchOf(carlos, kira.id, seen.ana!.id);

    await carlos
      .post(`/lost-reports/${kira.id}/close`)
      .send({ reason: 'FOUND', resolvingMatchId })
      .expect(200);

    expect(summary(await world.deliver())).toEqual([
      'REPORT_CLOSED_THANKS → ana',
      'REPORT_CLOSED_THANKS → elena',
      'REPORT_CLOSED_THANKS → fran',
    ]);
    expect(await statusOf('ana')).toBe('ARCHIVED');
    expect(await statusOf('bruno')).toBe('ACTIVE');
  });

  it('should put away what nobody holds once its fifteen days are over', async () => {
    setClock('2027-01-31T10:59:00+01:00');
    await world.runClocks(new Date());
    expect(await statusOf('bruno')).toBe('ACTIVE');

    setClock('2027-01-31T12:00:00+01:00');
    await world.runClocks(new Date());

    for (const name of ['bruno', 'diego', 'elena', 'fran']) {
      expect(await statusOf(name)).toBe('ARCHIVED');
    }
    expect(await world.deliver()).toEqual([]);
  });
});
