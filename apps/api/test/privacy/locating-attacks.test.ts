// Ways somebody tried to work out where a person lives, each one repeated here with
// the real place at two ends of its cell: what the attacker learns has to be the same.
import { randomUUID } from 'node:crypto';
import { publicPoint } from '@huellas/shared';
import type {
  CreatedSighting,
  LatLng,
  MatchDecisionResult,
  OwnerLostReport,
  OwnerMatch,
  PublicSighting,
} from '@huellas/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  ago,
  createUser,
  createWorld,
  north,
  somewhere,
  Visitor,
} from '../../src/sightings/testing/world.js';
import type { World } from '../../src/sightings/testing/world.js';
import { data, publishReport } from './kit.js';

let world: World;

beforeAll(async () => {
  world = await createWorld('locating');
});
afterAll(async () => {
  await world.close();
});

const DOG = { colors: ['BROWN', 'WHITE'], size: 'MEDIUM' };
const person = async () => new Visitor(world, await createUser(world));

/** A cell nobody else of this file uses, and two places of it far from each other. */
function aCell() {
  const centre = publicPoint(somewhere());
  const ends = [north(400, centre), north(-400, centre)] as const;
  expect(ends.map(publicPoint)).toEqual([centre, centre]);
  return { centre, one: ends[0], other: ends[1] };
}

const report = (owner: Visitor, at: LatLng, extra: object = {}) =>
  publishReport(owner, at, { ...DOG, lostAt: ago(24), ...extra });

async function sighting(finder: Visitor, at: LatLng, extra: object = {}) {
  const response = await finder.publish({
    species: 'DOG',
    inCustody: false,
    location: { ...at, source: 'DEVICE' },
    occurredAt: ago(1),
    ...DOG,
    ...extra,
  });
  expect(response.status).toBe(201);
  return (response.body as { data: CreatedSighting }).data;
}

const move = (who: Visitor, path: string, to: LatLng) =>
  who
    .send('patch', path)
    .send({ location: { ...to, source: 'DEVICE' } })
    .expect(200);

const matchesOf = async (owner: Visitor, reportId: string) =>
  data<OwnerMatch[]>(await owner.send('get', `/lost-reports/${reportId}/matches`).expect(200));

/** The point where an answer changes, between one that says yes and one that says no. */
async function edge(from: LatLng, meters: number, says: (at: LatLng) => Promise<boolean>) {
  let [inside, outside] = [0, meters];
  while (Math.abs(outside - inside) > 5) {
    const middle = (inside + outside) / 2;
    if (await says(north(middle, from))) inside = middle;
    else outside = middle;
  }
  return Math.round(inside);
}

describe('finding where somebody lives', () => {
  it('should not work by moving a draft around a sighting and reading the distance', async () => {
    const home = aCell();
    const finder = new Visitor(world);
    const victim = await sighting(finder, home.one, {
      inCustody: true,
      currentLocation: 'HOME',
      contact: { phone: '+34611222333' },
    });
    const attacker = await person();
    const seen = data<PublicSighting>(
      await attacker.send('get', `/public/sightings/${victim.sighting.id}`).expect(200),
    );
    const { id } = data<OwnerLostReport>(
      await attacker
        .send('post', '/lost-reports')
        .set('Idempotency-Key', randomUUID())
        .send({ animal: { species: 'DOG' } })
        .expect(201),
    );
    const within = async (at: LatLng) => {
      await attacker
        .send('patch', `/lost-reports/${id}`)
        .send({ ...DOG, lostAt: seen.occurredAt, location: { ...at, source: 'DEVICE' } })
        .expect(200);
      const found = await matchesOf(attacker, id);
      return (
        found.find((match) => match.sighting.id === victim.sighting.id)?.explanation
          ?.distanceBand === 'LT_1'
      );
    };
    const survey = async () => [
      await edge(seen.location!, 2_500, within),
      await edge(seen.location!, -2_500, within),
    ];

    const before = await survey();
    await finder
      .send('patch', `/sightings/${victim.sighting.id}`)
      .set('X-Sighting-Token', victim.sightingToken)
      .send({ location: { ...home.other, source: 'DEVICE' } })
      .expect(200);

    expect(await survey()).toEqual(before);
    expect(before[0]).toBeGreaterThan(500);
  });

  it('should not work by moving a sighting and asking to link it', async () => {
    const home = aCell();
    const owner = await person();
    const { id: reportId, code } = await report(owner, home.one);
    const attacker = await person();
    const { sighting: probe } = await sighting(attacker, north(20_000, home.centre));
    const links = async (at: LatLng) => {
      await move(attacker, `/sightings/${probe.id}`, at);
      const answer = await attacker
        .send('post', `/sightings/${probe.id}/links`)
        .send({ reportCodes: [code] });
      return answer.status === 200;
    };
    const survey = () => edge(home.centre, 30_000, links);

    const before = await survey();
    await move(owner, `/lost-reports/${reportId}`, home.other);

    expect(await survey()).toBe(before);
    expect(before).toBeGreaterThan(24_000);
  });

  it('should not work with the order of the reports offered to whoever saw one', async () => {
    const home = aCell();
    const finder = await person();
    const from = north(2_000, home.centre);
    await report(await person(), north(2_000, from), { name: 'Decoy' });
    const owner = await person();
    const { id: reportId } = await report(owner, home.one, { name: 'Target' });
    const order = async () =>
      (await sighting(finder, from)).candidates.map((candidate) => candidate.report.name);

    const before = await order();
    await move(owner, `/lost-reports/${reportId}`, home.other);

    expect(await order()).toEqual(before);
    expect(before).toEqual(expect.arrayContaining(['Decoy', 'Target']));
  });

  it('should not work with the order of the sightings an owner reads', async () => {
    const home = aCell();
    const owner = await person();
    const { id: reportId } = await report(owner, north(2_000, home.centre));
    const finder = await person();
    const occurredAt = ago(1);
    const still = await sighting(finder, home.centre, { occurredAt });
    const moving = await sighting(finder, home.one, { occurredAt });
    const order = async () => (await matchesOf(owner, reportId)).map((match) => match.sighting.id);

    const before = await order();
    await move(finder, `/sightings/${moving.sighting.id}`, home.other);

    expect(await order()).toEqual(before);
    expect(before).toEqual(expect.arrayContaining([still.sighting.id, moving.sighting.id]));
  });

  it('should not work with what is offered as similar to an accepted sighting', async () => {
    const home = aCell();
    const owner = await person();
    const { id: reportId } = await report(owner, home.centre);
    const mine = await sighting(await person(), home.centre);
    const finder = await person();
    // A cell about 1.7 km away, at the edge of what counts as similar.
    const other = publicPoint(north(1_700, home.centre));
    const victim = await sighting(finder, north(-400, other));
    const match = (await matchesOf(owner, reportId)).find(
      (found) => found.sighting.id === mine.sighting.id,
    )!;
    const listed = async () => {
      const decided = data<MatchDecisionResult>(
        await owner
          .send('post', `/matches/${match.id}/decision`)
          .send({ status: 'ACCEPTED' })
          .expect(200),
      );
      return decided.similar!.map(({ id }) => id).includes(victim.sighting.id);
    };

    const before = await listed();
    await move(finder, `/sightings/${victim.sighting.id}`, north(400, other));

    expect(await listed()).toBe(before);
    expect(before).toBe(true);
  });
});
