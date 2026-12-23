// A report made up to get the contact of whoever saw an animal must not be able to
// destroy their sighting nor keep it from the real owner.
import { randomUUID } from 'node:crypto';
import type { CreatedSighting, LatLng, MatchDecisionResult, OwnerMatch } from '@huellas/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AccountService } from '../../src/account/account.service.js';
import {
  ago,
  createUser,
  createWorld,
  somewhere,
  Visitor,
} from '../../src/sightings/testing/world.js';
import type { World } from '../../src/sightings/testing/world.js';
import { data, publishReport } from './kit.js';

let world: World;

beforeAll(async () => {
  world = await createWorld('false_reports');
});
afterAll(async () => {
  await world.close();
});

const DOG = { colors: ['BROWN', 'WHITE'], size: 'MEDIUM' };
const person = async () => new Visitor(world, await createUser(world));
const report = (owner: Visitor, at: LatLng) =>
  publishReport(owner, at, { ...DOG, lostAt: ago(24) });

async function seen(at: LatLng, phone: string): Promise<string> {
  const response = await new Visitor(world).publish({
    species: 'DOG',
    inCustody: false,
    location: { ...at, source: 'DEVICE' },
    occurredAt: ago(1),
    // With an address: somebody who can be told, so that accepting takes the sighting.
    contact: { phone, email: `${randomUUID()}@example.test` },
    ...DOG,
  });
  expect(response.status).toBe(201);
  return (response.body as { data: CreatedSighting }).data.sighting.id;
}

const matchesOf = async (owner: Visitor, reportId: string) =>
  data<OwnerMatch[]>(await owner.send('get', `/lost-reports/${reportId}/matches`).expect(200));

/** A report that takes the sighting as its own, and reads the contact. */
async function take(owner: Visitor, reportId: string, sightingId: string) {
  const match = (await matchesOf(owner, reportId)).find((m) => m.sighting.id === sightingId)!;
  const decided = data<MatchDecisionResult>(
    await owner
      .send('post', `/matches/${match.id}/decision`)
      .send({ status: 'ACCEPTED' })
      .expect(200),
  );
  return { match, decided };
}

const sightingOf = (id: string) => world.prisma.sighting.findUniqueOrThrow({ where: { id } });

describe('a report made up to take a sighting', () => {
  it.each([
    ['closes for another reason', { reason: 'OTHER' }],
    ['says it was found, with no sighting', { reason: 'FOUND' }],
  ])('should give it back to everybody when it %s', async (_case, closing) => {
    const at = somewhere();
    const victim = await seen(at, '+34611000111');
    const thief = await person();
    const fake = await report(thief, at);
    await take(thief, fake.id, victim);
    const owner = await person();
    const real = await report(owner, at);

    await thief.send('post', `/lost-reports/${fake.id}/close`).send(closing).expect(200);

    expect(await sightingOf(victim)).toMatchObject({ status: 'ACTIVE', closeCause: null });
    expect((await matchesOf(owner, real.id)).map((m) => m.sighting.id)).toContain(victim);
    // Nothing is left of what the made-up report had decided.
    await take(owner, real.id, victim);
    expect(await sightingOf(victim)).toMatchObject({ status: 'CONFIRMED' });
  });

  it('should give it back when its account is deleted', async () => {
    const at = somewhere();
    const victim = await seen(at, '+34611000222');
    const thief = await person();
    const fake = await report(thief, at);
    await take(thief, fake.id, victim);

    await world.app.get(AccountService).delete(thief.userId!, false);

    expect(await sightingOf(victim)).toMatchObject({ status: 'ACTIVE' });
  });

  it('should put away the sighting the animal was found through', async () => {
    const at = somewhere();
    const found = await seen(at, '+34611000333');
    const owner = await person();
    const mine = await report(owner, at);
    const { match } = await take(owner, mine.id, found);

    await owner
      .send('post', `/lost-reports/${mine.id}/close`)
      .send({ reason: 'FOUND', resolvingMatchId: match.id })
      .expect(200);

    expect(await sightingOf(found)).toMatchObject({ status: 'ARCHIVED', closeCause: null });
  });
});
