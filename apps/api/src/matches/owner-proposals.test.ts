// What an owner may and may not link by themselves, and what linking it changes.
import { randomUUID } from 'node:crypto';
import type { OwnerMatch } from '@huellas/shared';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { days, round, setClock } from '../../test/clocks/kit.js';
import { createWorld, dataOf, errorOf } from '../../test/journeys/world.js';
import type { Person, World } from '../../test/journeys/world.js';
import {
  accept,
  anEmail,
  decide,
  matchOf,
  publish,
  sighting,
} from '../../test/privacy/journey-kit.js';

let world: World;
let marta: Person;
let carlos: Person;
let toby: { id: string; code: string };
let nala: { id: string; code: string };

const propose = (owner: Person, reportId: string, sightingId: string) =>
  owner.post(`/lost-reports/${reportId}/matches`).send({ sightingId });
const refusal = async (owner: Person, reportId: string, sightingId: string, status = 409) =>
  errorOf(await propose(owner, reportId, sightingId).expect(status)).code;
const statusOf = async (id: string) =>
  (await world.prisma.sighting.findUniqueOrThrow({ where: { id } })).status;
/** A sighting with nothing alike, which the matching never links. */
const unalike = () =>
  sighting(
    world,
    { email: anEmail() },
    {
      extra: {
        colors: ['BLACK'],
        size: 'LARGE',
        sex: 'FEMALE',
        collar: 'NO',
        collarColor: undefined,
        coatLength: 'LONG',
      },
    },
  );

beforeAll(async () => {
  setClock('2027-01-10T10:00:00+01:00');
  world = await createWorld('owner_proposals');
  marta = world.person('marta');
  carlos = world.person('carlos');
  await marta.signUp();
  await carlos.signUp();
  toby = await publish(marta);
  nala = await publish(carlos, { name: 'Nala' });
});

afterAll(async () => {
  vi.useRealTimers();
  await world.close();
});

describe('linking a sighting by hand', () => {
  it('should answer nothing about a report or a sighting that are not there', async () => {
    const seen = await unalike();

    expect(await refusal(carlos, toby.id, seen.id, 404)).toBe('NOT_FOUND');
    expect(await refusal(marta, toby.id, randomUUID(), 404)).toBe('NOT_FOUND');
  });

  it('should only work on an open report', async () => {
    const draft = dataOf<{ id: string }>(
      await marta
        .post('/lost-reports')
        .set('Idempotency-Key', randomUUID())
        .send({ animal: { species: 'DOG' } })
        .expect(201),
    );
    const seen = await unalike();

    expect(await refusal(marta, draft.id, seen.id)).toBe('REPORT_NOT_OPEN');
  });

  it('should not link a sighting of their own, also left without signing in', async () => {
    const own = await sighting(world, { email: marta.email }, { account: marta });
    const unsigned = await sighting(world, { email: marta.email });

    expect(await refusal(marta, toby.id, own.id)).toBe('OWN_SIGHTING');
    expect(await refusal(marta, toby.id, unsigned.id)).toBe('OWN_SIGHTING');
  });

  it('should not link one that its author has closed', async () => {
    const seen = await unalike();
    await seen.person
      .post(`/sightings/${seen.id}/close`)
      .set('x-sighting-token', seen.token)
      .expect(200);

    expect(await refusal(marta, toby.id, seen.id)).toBe('SIGHTING_NOT_AVAILABLE');
  });

  it('should make a suggestion nobody had looked at into something a person says', async () => {
    const seen = await sighting(world, { email: anEmail() });

    const match = dataOf<OwnerMatch>(await propose(marta, toby.id, seen.id).expect(200));

    expect(match.origin).toBe('PROPOSED_BY_OWNER');
    expect(match.score).toBeGreaterThanOrEqual(40);
  });

  it('should hold a sighting past its days, unlike a suggestion', async () => {
    const [linked, left] = [await unalike(), await unalike()];
    await propose(marta, toby.id, linked.id).expect(200);

    days(16);
    await round(world);

    expect(await statusOf(linked.id)).toBe('ACTIVE');
    expect(await statusOf(left.id)).toBe('ARCHIVED');
  });

  it('should wait behind the owner who has already said it is theirs', async () => {
    const seen = await sighting(world, { email: anEmail() });
    await accept(carlos, nala.id, seen.id);

    const match = dataOf<OwnerMatch>(await propose(marta, toby.id, seen.id).expect(200));

    expect(match).toMatchObject({ status: 'BLOCKED', blockedByAnotherReport: true });
    const refused = await decide(marta, match.id, 'UNSURE').expect(409);
    expect(errorOf(refused).code).toBe('MATCH_BLOCKED');
    await decide(carlos, await matchOf(carlos, nala.id, seen.id), 'PENDING').expect(200);
    await decide(marta, match.id, 'UNSURE').expect(200);
  });
});

describe('the record of the scores', () => {
  it('should keep also those too low to suggest, with what was compared', async () => {
    const seen = await unalike();

    const logged = await world.prisma.matchScoreLog.findUniqueOrThrow({
      where: { lostReportId_sightingId: { lostReportId: toby.id, sightingId: seen.id } },
    });

    expect(logged.score).toBeLessThan(40);
    expect(logged.pointsInPlay).toBeGreaterThan(0);
    expect(logged.details).toMatchObject({
      suggested: false,
      mismatched: expect.any(Array) as unknown[],
    });
    expect(await world.prisma.match.count({ where: { sightingId: seen.id } })).toBe(0);
  });
});
