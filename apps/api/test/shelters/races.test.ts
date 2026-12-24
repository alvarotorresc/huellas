// What happens when two people of a shelter act at once, or one acts just as they
// are removed. Nothing is replaced: the requests run against the same database.
import { randomUUID } from 'node:crypto';
import type {
  CreatedSighting,
  OwnerMatch,
  ShelterAnimal,
  ShelterMember,
  Transfer,
} from '@huellas/shared';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createWorld, dataOf, errorOf, hoursAgo, summary } from '../journeys/world.js';
import type { Person, World } from '../journeys/world.js';
import {
  administrator,
  ALL_DOG,
  foundShelter,
  join,
  lose,
  NEARBY,
  publishIn,
  reauthenticate,
  takenIn,
  transferVersion,
} from './kit.js';

let world: World;
let admin: Person;
let lucia: Person;
let pedro: Person;
let shelterId: string;

beforeAll(async () => {
  world = await createWorld('shelter_races');
  admin = await administrator(world);
  lucia = await world.person('lucia').signUp();
  pedro = await world.person('pedro').signUp();
  shelterId = (await foundShelter(world, admin, lucia)).shelterId;
  await join(world, lucia, shelterId, pedro);
});

afterAll(async () => {
  await world.close();
});

/** Waits until a request is held by a lock the test is keeping. */
const untilBlocked = () =>
  vi.waitFor(
    async () => {
      const [{ waiting }] = await world.prisma.$queryRaw<[{ waiting: number }]>`
        SELECT count(*)::int AS waiting FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event_type = 'Lock'`;
      expect(waiting).toBeGreaterThan(0);
    },
    { timeout: 10_000, interval: 50 },
  );

/** Somebody with an account who says they took a dog to the shelter. */
async function requestTransfer(name: string): Promise<{ finder: Person; transferId: string }> {
  const finder = await world.person(name).signUp();
  const published = await finder.report({
    species: 'DOG',
    inCustody: true,
    currentLocation: 'HOME',
    location: { ...NEARBY, source: 'DEVICE' },
    occurredAt: hoursAgo(2),
    colors: ['BLACK'],
    contact: { email: finder.email },
  });
  const { sighting } = dataOf<CreatedSighting>(published);
  const asked = await finder
    .post(`/sightings/${sighting.id}/transfers`)
    .send({ shelterId })
    .expect(201);
  await world.deliver();
  return { finder, transferId: dataOf<Transfer>(asked).id };
}

describe('a member removed in the middle of an action', () => {
  it('should not let the action through once the removal is committed', async () => {
    const marta = await world.person('marta').signUp();
    const membershipId = await join(world, lucia, shelterId, marta);
    const before = await world.prisma.sighting.count({ where: { shelterId } });

    let pending: Promise<{ status: number; body: unknown }> | undefined;
    await world.prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT 1 FROM shelters WHERE id = ${shelterId}::uuid FOR UPDATE`;
        pending = publishIn(marta, shelterId).then((response) => response);
        await untilBlocked();
        await tx.shelterMember.update({
          where: { id: membershipId },
          data: { status: 'REMOVED', removedAt: new Date() },
        });
      },
      { timeout: 20_000 },
    );
    const response = await pending!;

    expect([response.status, errorOf(response).code]).toEqual([404, 'NOT_FOUND']);
    expect(await world.prisma.sighting.count({ where: { shelterId } })).toBe(before);
  });

  it('should not let the last two members remove each other', async () => {
    const eva = await world.person('eva').signUp();
    const nico = await world.person('nico').signUp();
    const other = (await foundShelter(world, admin, eva, { organisationName: 'Gatos del Coso' }))
      .shelterId;
    const nicoId = await join(world, eva, other, nico);
    const [first] = dataOf<ShelterMember[]>(await nico.get(`/shelters/${other}/members`));
    await reauthenticate(world, eva);
    await reauthenticate(world, nico);

    const answers = await Promise.all([
      eva.delete(`/shelters/${other}/members/${nicoId}`),
      nico.delete(`/shelters/${other}/members/${first!.id}`),
    ]);

    expect(answers.map((answer) => answer.status).sort()).toEqual([204, 404]);
    expect(
      await world.prisma.shelterMember.count({ where: { shelterId: other, status: 'ACTIVE' } }),
    ).toBe(1);
    expect(await world.prisma.shelter.findUniqueOrThrow({ where: { id: other } })).toMatchObject({
      status: 'ACTIVE',
    });
  });
});

describe('two members answering at once', () => {
  it('should take an animal in once when both accept', async () => {
    const { transferId } = await requestTransfer('nora');
    const profiles = await world.prisma.animal.count();
    const version = await transferVersion(lucia, shelterId, transferId);

    const answers = await Promise.all([
      lucia.post(`/transfers/${transferId}/accept`).send({ version }),
      pedro.post(`/transfers/${transferId}/accept`).send({ version }),
    ]);

    expect(answers.map((answer) => answer.status)).toEqual([200, 200]);
    expect(await world.prisma.animal.count()).toBe(profiles + 1);
    expect(summary(await world.deliver())).toEqual(['TRANSFER_RESOLVED → nora']);
  });

  it('should keep one answer when they disagree', async () => {
    const { transferId } = await requestTransfer('sara');

    const version = await transferVersion(lucia, shelterId, transferId);

    const answers = await Promise.all([
      lucia.post(`/transfers/${transferId}/accept`).send({ version }),
      pedro.post(`/transfers/${transferId}/reject`),
    ]);

    expect(answers.map((answer) => answer.status).sort()).toEqual([200, 409]);
    const refused = answers.find((answer) => answer.status === 409)!;
    expect(errorOf(refused).code).toBe('TRANSFER_RESOLVED');
    expect(await world.deliver()).toHaveLength(1);
  });

  it('should use a code of adoption for one person only', async () => {
    const stray = await takenIn(lucia, shelterId, { colors: ['TAN'] });
    const offered = await lucia
      .post(`/shelters/${shelterId}/animals`)
      .set('Idempotency-Key', randomUUID())
      .send({ sightingId: stray.id })
      .expect(201);
    const { id } = dataOf<ShelterAnimal>(offered);
    const path = `/shelters/${shelterId}/animals/${id}`;
    await lucia.patch(path).send({ status: 'ADOPTION_RESERVED' }).expect(200);
    await lucia.patch(path).send({ status: 'ADOPTED' }).expect(200);
    const { code } = dataOf<{ code: string }>(await lucia.post(`${path}/transfer-code`));
    const [ana, leo] = [await world.person('ana').signUp(), await world.person('leo').signUp()];
    await world.deliver();

    const answers = await Promise.all([
      ana.post('/animal-transfers/accept').send({ code }),
      leo.post('/animal-transfers/accept').send({ code: code.toLowerCase() }),
    ]);

    expect(answers.map((answer) => answer.status).sort()).toEqual([200, 400]);
    expect(await world.prisma.animalOwner.count({ where: { animalId: id } })).toBe(1);
  });
});

describe('an owner and a shelter acting at once', () => {
  it('should never leave a dog both adopted and claimed', async () => {
    const stray = await takenIn(lucia, shelterId, {
      colors: ['BROWN'],
      size: 'MEDIUM',
    });
    const offered = await lucia
      .post(`/shelters/${shelterId}/animals`)
      .set('Idempotency-Key', randomUUID())
      .send({ sightingId: stray.id })
      .expect(201);
    const path = `/shelters/${shelterId}/animals/${dataOf<ShelterAnimal>(offered).id}`;
    await lucia.patch(path).send({ status: 'ADOPTION_RESERVED' }).expect(200);
    const diego = await world.person('diego').signUp();
    const report = await lose(diego, { ...ALL_DOG, name: 'Canela' }, NEARBY);
    const matches = dataOf<OwnerMatch[]>(await diego.get(`/lost-reports/${report.id}/matches`));
    const match = matches.find((row) => row.sighting.id === stray.id)!;
    await world.deliver(new Date(Date.now() + 3 * 60 * 1000));

    const [claimed, adopted] = await Promise.all([
      diego.post(`/matches/${match.id}/decision`).send({ status: 'ACCEPTED' }),
      pedro.patch(path).send({ status: 'ADOPTED' }),
    ]);

    expect([claimed.status, adopted.status].sort()).toEqual([200, 409]);
    const sighting = await world.prisma.sighting.findUniqueOrThrow({ where: { id: stray.id } });
    const animal = await world.prisma.animal.findUniqueOrThrow({
      where: { id: dataOf<ShelterAnimal>(offered).id },
    });
    // A claim that got there first only asks: nothing moves until it is answered.
    expect([sighting.status, animal.status]).toEqual(
      claimed.status === 200 ? ['ACTIVE', 'ADOPTION_RESERVED'] : ['CLOSED', 'ADOPTED'],
    );
    await world.deliver();
  });
});
