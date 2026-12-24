// What is approved is exactly what was read: anything that can be rewritten while
// it is on somebody's screen is refused if it changed in between.
import { randomUUID } from 'node:crypto';
import type {
  CreatedSighting,
  Shelter,
  ShelterTransfer,
  Transfer,
  Verification,
} from '@huellas/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createWorld, dataOf, errorOf, hoursAgo, picture } from '../journeys/world.js';
import type { Person, World } from '../journeys/world.js';
import { administrator, application, askToBeShelter, foundShelter, NEARBY } from './kit.js';

let world: World;
let admin: Person;

beforeAll(async () => {
  world = await createWorld('shelter_read');
  admin = await administrator(world);
});
afterAll(async () => {
  await world.close();
});

const signed = (name: string) => world.person(`${name}-${randomUUID().slice(0, 6)}`).signUp();

const queued = async (match: (each: Verification) => boolean) =>
  dataOf<Verification[]>(await admin.get('/admin/verification-requests').expect(200)).find(match)!;

const approve = ({ id, version }: Pick<Verification, 'id' | 'version'>) =>
  admin.post(`/admin/verification-requests/${id}/approve`).send({ version });

describe('approving a change of a verified shelter', () => {
  async function asked() {
    const founder = await signed('founder');
    const { shelterId } = await foundShelter(world, admin, founder);
    const base = `/shelters/${shelterId}`;
    await founder.patch(base).send({ name: 'Refugio Ribera Zaragoza' }).expect(200);
    const read = await queued((each) => each.shelterId === shelterId);
    const published = async () => dataOf<Shelter>(await founder.get(base).expect(200));
    return { founder, base, read, published };
  }

  it('publishes nothing that was written after it was read', async () => {
    const { founder, base, read, published } = await asked();
    await founder
      .patch(base)
      .send({ name: 'Protectora Municipal', publicEmail: 'cobros@otra.example' })
      .expect(200);

    const refused = await approve(read).expect(409);

    expect(errorOf(refused).code).toBe('CONTENT_CHANGED');
    expect(await published()).toMatchObject({
      name: 'Refugio Ribera',
      publicEmail: 'hola@ribera.example',
    });
    const now = await queued((each) => each.id === read.id);
    expect(now.organisationName).toBe('Protectora Municipal');
    await approve(now).expect(200);
    expect((await published()).name).toBe('Protectora Municipal');
  });

  it('refuses one whose phone was taken away in between', async () => {
    const { founder, base, read } = await asked();
    await founder.patch(base).send({ publicPhone: null }).expect(200);

    await approve(read).expect(409);
  });

  it('accepts one that says again what was read', async () => {
    const { founder, base, read, published } = await asked();
    await founder.patch(base).send({ name: 'Otra cosa' }).expect(200);
    await founder.patch(base).send({ name: 'Refugio Ribera Zaragoza' }).expect(200);

    await approve(read).expect(200);
    expect((await published()).name).toBe('Refugio Ribera Zaragoza');
  });

  it('asks to be told what was read', async () => {
    const { read } = await asked();
    await admin.post(`/admin/verification-requests/${read.id}/approve`).expect(400);
  });
});

describe('approving an application that was sent again', () => {
  it('does not approve what was written after it was read', async () => {
    const founder = await signed('applicant');
    const { id } = dataOf<Verification>(await askToBeShelter(founder).expect(201));
    const read = await queued((each) => each.id === id);
    await admin
      .post(`/admin/verification-requests/${id}/reject`)
      .send({ reason: 'No papers' })
      .expect(200);
    await founder
      .put(`/verification-requests/${id}`)
      .send(application({ organisationName: 'Protectora Reescrita' }))
      .expect(200);

    const refused = await approve(read).expect(409);

    expect(errorOf(refused).code).toBe('CONTENT_CHANGED');
    expect(await world.prisma.shelter.count({ where: { name: 'Protectora Reescrita' } })).toBe(0);
    await approve(await queued((each) => each.id === id)).expect(200);
  });
});

describe('taking in an animal somebody says they have brought', () => {
  async function brought() {
    const keeper = await signed('keeper');
    const { shelterId } = await foundShelter(world, admin, keeper);
    const finder = world.person(`finder-${randomUUID().slice(0, 6)}`);
    const { sighting, sightingToken } = dataOf<CreatedSighting>(
      await finder.report(
        {
          species: 'DOG',
          inCustody: true,
          currentLocation: 'HOME',
          location: { ...NEARBY, source: 'DEVICE' },
          occurredAt: hoursAgo(3),
          colors: ['BROWN'],
          comment: 'Friendly and calm',
          contact: { email: finder.email },
        },
        await picture(),
      ),
    );
    const mine = (path: string) => `/sightings/${sighting.id}${path}`;
    const { id } = dataOf<Transfer>(
      await finder
        .post(mine('/transfers'))
        .set('x-sighting-token', sightingToken)
        .send({ shelterId })
        .expect(201),
    );
    const read = async () =>
      dataOf<ShelterTransfer[]>(
        await keeper.get(`/shelters/${shelterId}/transfers`).expect(200),
      ).find((each) => each.id === id)!;
    const accept = (version: string) => keeper.post(`/transfers/${id}/accept`).send({ version });
    return { finder, sightingToken, mine, read, accept, sightingId: sighting.id };
  }

  const inShelter = async (sightingId: string) =>
    (await world.prisma.sighting.findUniqueOrThrow({ where: { id: sightingId } })).shelterId;

  it('refuses one whose words changed since the shelter read it', async () => {
    const { finder, sightingToken, mine, read, accept, sightingId } = await brought();
    const before = await read();
    await finder
      .patch(mine(''))
      .set('x-sighting-token', sightingToken)
      .send({ comment: 'Ask me for a reward before anything' })
      .expect(200);

    const refused = await accept(before.version).expect(409);

    expect(errorOf(refused).code).toBe('CONTENT_CHANGED');
    expect(await inShelter(sightingId)).toBeNull();
    const now = await read();
    expect(now.sighting.comment).toBe('Ask me for a reward before anything');
    await accept(now.version).expect(200);
    expect(await inShelter(sightingId)).not.toBeNull();
  });

  it('refuses one whose photo changed since the shelter read it', async () => {
    const { finder, sightingToken, mine, read, accept, sightingId } = await brought();
    const before = await read();
    await finder
      .put(mine('/photo'))
      .set('x-sighting-token', sightingToken)
      .attach('photo', await picture(), 'other.jpg')
      .expect(200);

    await accept(before.version).expect(409);
    expect(await inShelter(sightingId)).toBeNull();
  });
});
