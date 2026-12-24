// A shelter hands a profile over by email to whatever address it types, so what it
// may send is bounded, and one shelter cannot use up what another one may send.
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createWorld, dataOf, errorOf } from '../journeys/world.js';
import type { Person, World } from '../journeys/world.js';
import { administrator, foundShelter } from '../shelters/kit.js';

let world: World;
let admin: Person;

beforeAll(async () => {
  world = await createWorld('limits_adoption');
  admin = await administrator(world);
});
afterAll(async () => {
  await world.close();
});

const signed = (name: string) => world.person(`${name}-${randomUUID().slice(0, 6)}`).signUp();

async function shelterWithAdopted(count = 1) {
  const founder = await signed('founder');
  const { shelterId } = await foundShelter(world, admin, founder);
  const animals: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const created = dataOf<{ id: string }>(
      await founder
        .post(`/shelters/${shelterId}/animals`)
        .set('Idempotency-Key', randomUUID())
        .send({ animal: { species: 'DOG', name: 'Nube' } })
        .expect(201),
    );
    for (const status of ['ADOPTION_RESERVED', 'ADOPTED']) {
      await founder
        .patch(`/shelters/${shelterId}/animals/${created.id}`)
        .send({ status })
        .expect(200);
    }
    animals.push(created.id);
  }
  const send = (animal: number, adopterEmail: string, ip = founder.ip) =>
    founder
      .post(`/shelters/${shelterId}/animals/${animals[animal]!}/transfer-code`)
      .set('X-Forwarded-For', ip)
      .send({ adopterEmail });
  return { send };
}

const reached = async (who: Person) =>
  (await world.deliver()).filter((mail) => mail.to === who.name).length;

describe('the link to an adopted animal', () => {
  it('reaches one address only a few times a day, from wherever it is asked', async () => {
    const shelter = await shelterWithAdopted(2);
    const victim = world.person('victim');
    await world.deliver();

    const statuses: number[] = [];
    for (let i = 0; i < 12; i += 1) {
      statuses.push((await shelter.send(i % 2, victim.email, `10.9.${String(i)}.1`)).status);
    }

    expect(statuses.filter((status) => status === 200)).toHaveLength(3);
    expect(await reached(victim)).toBe(3);
    // Another shelter still reaches the same person.
    const other = await shelterWithAdopted();
    await other.send(0, victim.email).expect(200);
    expect(await reached(victim)).toBe(1);
  });

  it('stops being issued for one animal after a few, and not for the others', async () => {
    const shelter = await shelterWithAdopted(2);
    const statuses: number[] = [];
    for (let i = 0; i < 6; i += 1) {
      statuses.push((await shelter.send(0, `adopter-${String(i)}@example.test`)).status);
    }

    expect(statuses).toEqual([200, 200, 200, 200, 200, 429]);
    const refused = await shelter.send(0, 'another@example.test');
    expect(errorOf(refused).code).toBe('TOO_MANY_REQUESTS');
    await shelter.send(1, 'another@example.test').expect(200);
  });
});
