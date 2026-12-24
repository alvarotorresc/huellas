// How much one account or one shelter may put on the disk of the photos, and what
// that leaves to everybody else: a full disk stops new accounts.
import { randomBytes, randomUUID } from 'node:crypto';
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { AnimalDto, OwnerLostReport, ShelterAnimal } from '@huellas/shared';
import sharp from 'sharp';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { QUOTAS, LIMITS } from '../../src/rate-limit/index.js';
import { DISK_PROBE } from '../../src/system-flags/spend.config.js';
import { publishSeen, seen } from '../admin/kit.js';
import { createWorld, dataOf, errorOf, minutesFromNow, picture } from '../journeys/world.js';
import type { Person, World } from '../journeys/world.js';
import { administrator, foundShelter, takenIn } from '../shelters/kit.js';

let world: World;
/** The other stories are about their own limits, not about what a fuller disk gives up. */
let measured = false;
/** A disk to scale: 60 MB, holding nothing but the photos. */
const CAPACITY = 60 * 1024 * 1024;

function bytesIn(folder: string): number {
  let total = 0;
  try {
    for (const name of readdirSync(folder, { recursive: true, encoding: 'utf8' })) {
      const file = statSync(join(folder, name));
      if (file.isFile()) total += file.size;
    }
  } catch {
    return 0;
  }
  return total;
}

beforeAll(async () => {
  world = await createWorld('limits_storage', [
    [
      DISK_PROBE,
      () =>
        Promise.resolve({ used: measured ? bytesIn(world.photoFolder) : 0, capacity: CAPACITY }),
    ],
  ]);
});
afterAll(() => world.close());

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
});
afterEach(() => {
  vi.useRealTimers();
});

/** Past the allowance of requests of one address, or past a day. */
const later = (ms: number) => vi.setSystemTime(Date.now() + ms);
const aMinute = () => later(61_000);
const aDay = () => later(25 * 60 * 60 * 1000);

let requests = 0;
/** Every so often, so that only the limits under test are ever reached. */
const pace = () => {
  requests += 1;
  if (requests % 50 === 0) aMinute();
};

const signed = (name: string) => world.person(`${name}-${randomUUID().slice(0, 6)}`).signUp();

/** There is only one, and more than one story needs it. */
let admin: Promise<Person> | undefined;
const theAdmin = () => (admin ??= administrator(world));

function newAnimal(person: Person, path = '/animals', body: object = { species: 'DOG' }) {
  pace();
  return person.post(path).set('Idempotency-Key', randomUUID()).send(body);
}

function newPhoto(person: Person, path: string, photo: Buffer, key: string = randomUUID()) {
  pace();
  return person.post(path).set('Idempotency-Key', key).attach('file', photo, 'p.jpg');
}

/** A phone photo full of grain, which does not compress. */
const noisy = () =>
  sharp(randomBytes(1600 * 1200 * 3), { raw: { width: 1600, height: 1200, channels: 3 } })
    .jpeg({ quality: 85 })
    .toBuffer();

describe('one account on its own', () => {
  it('cannot fill the disk, nor keep anybody else from signing up', async () => {
    measured = true;
    const greedy = await signed('greedy');
    const photo = await noisy();
    let accepted = 0;
    let refused = 0;
    for (let animal = 0; animal <= LIMITS.animalPerAccount.limit; animal += 1) {
      const made = await newAnimal(greedy);
      if (made.status !== 201) {
        expect(made.status).toBe(429);
        refused += 1;
        break;
      }
      const { id } = dataOf<AnimalDto>(made);
      for (let n = 0; n < 3; n += 1) {
        const added = await newPhoto(greedy, `/animals/${id}/photos`, photo);
        if (added.status === 201) accepted += 1;
        else refused += 1;
      }
    }

    expect(refused).toBeGreaterThan(0);
    expect(accepted).toBeLessThanOrEqual(LIMITS.photoPerAccount.limit);
    vi.useRealTimers();
    await world.runClocks(minutesFromNow(5));
    await signed('newcomer');
    measured = false;
  }, 120_000);

  it('counts a photo once, however often it is sent again, and none it refuses', async () => {
    aDay();
    const person = await signed('careful');
    const { id } = dataOf<AnimalDto>(await newAnimal(person).expect(201));
    const path = `/animals/${id}/photos`;
    const photo = await picture();
    const spent = () =>
      world.prisma.rateLimitHit.count({ where: { bucket: LIMITS.photoPerAccount.bucket } });
    const before = await spent();

    const key = randomUUID();
    await newPhoto(person, path, photo, key).expect(201);
    await newPhoto(person, path, photo, key).expect(201);
    await newPhoto(person, path, Buffer.from('not a picture')).expect(415);
    await newPhoto(person, path, photo).expect(201);
    await newPhoto(person, path, photo).expect(201);
    await newPhoto(person, path, photo).expect(409);

    expect((await spent()) - before).toBe(3);
  });

  it('holds only so many profiles and photos, whatever the days it takes', async () => {
    const hoarder = await signed('hoarder');
    const photo = await picture();
    const animals: string[] = [];
    const upload = async (path: string) => {
      const added = await newPhoto(hoarder, path, photo);
      if (added.status === 429) {
        aDay();
        return newPhoto(hoarder, path, photo);
      }
      return added;
    };
    for (let n = 0; n < QUOTAS.animalsPerAccount; n += 1) {
      if (n % LIMITS.animalPerAccount.limit === 0) aDay();
      const { id } = dataOf<AnimalDto>(await newAnimal(hoarder).expect(201));
      animals.push(id);
      for (let shot = 0; shot < 3; shot += 1) {
        expect((await upload(`/animals/${id}/photos`)).status).toBe(201);
      }
    }

    aDay();
    const oneMore = await newAnimal(hoarder).expect(409);
    expect(errorOf(oneMore).code).toBe('ANIMAL_LIMIT_REACHED');
    const fromADraft = await newAnimal(hoarder, '/lost-reports', {
      animal: { species: 'DOG' },
    }).expect(409);
    expect(errorOf(fromADraft).code).toBe('ANIMAL_LIMIT_REACHED');

    // A draft starts with the pictures of the profile, which are on the disk
    // already, and may replace them with new ones.
    let status = 201;
    for (const animalId of animals) {
      const draft = dataOf<OwnerLostReport>(
        await newAnimal(hoarder, '/lost-reports', { animalId }).expect(201),
      );
      for (const { id } of draft.photos) {
        pace();
        await hoarder.delete(`/lost-reports/${draft.id}/photos/${id}`).expect(204);
      }
      for (let shot = 0; shot < 3 && status === 201; shot += 1) {
        const added = await upload(`/lost-reports/${draft.id}/photos`);
        status = added.status;
        if (status !== 201) expect(errorOf(added).code).toBe('PHOTO_LIMIT_REACHED');
      }
      if (status !== 201) break;
    }

    expect(status).toBe(409);
    const held = await world.prisma.photo.findMany({
      where: {
        OR: [{ animalId: { in: animals } }, { lostReport: { animalId: { in: animals } } }],
      },
      distinct: ['storageKey'],
    });
    expect(held).toHaveLength(QUOTAS.picturesPerAccount);
  }, 180_000);
});

describe('the photos of what an account saw', () => {
  const quota = QUOTAS.picturesPerAccount;
  /** A small total, so that it is reached in three requests. */
  beforeAll(() => {
    Reflect.set(QUOTAS, 'picturesPerAccount', 2);
  });
  afterAll(() => {
    Reflect.set(QUOTAS, 'picturesPerAccount', quota);
  });

  const withPhoto = async (person: Person, key: string = randomUUID()) => {
    pace();
    return person
      .post('/sightings')
      .set('Idempotency-Key', key)
      .field('data', JSON.stringify(seen(person)))
      .attach('photo', await picture(), 'photo.jpg');
  };
  const putPhoto = async (person: Person, sightingId: string) => {
    pace();
    return person.put(`/sightings/${sightingId}/photo`).attach('photo', await picture(), 'p.jpg');
  };

  /** An account whose two pictures are those of two sightings. */
  async function full(name: string) {
    const person = await signed(name);
    const first = await publishSeen(person);
    await publishSeen(person);
    return { person, sightingId: first.sighting.id };
  }

  it('count in its total, and it can always tell without one', async () => {
    aDay();
    const { person } = await full('walker');
    const before = await world.prisma.sighting.count();

    const key = randomUUID();
    const refused = await withPhoto(person, key);
    expect([refused.status, errorOf(refused).code]).toEqual([409, 'PHOTO_LIMIT_REACHED']);
    expect(await world.prisma.sighting.count()).toBe(before);

    // The same request without its photo, under the same key.
    await person
      .post('/sightings')
      .set('Idempotency-Key', key)
      .field('data', JSON.stringify(seen(person)))
      .expect(201);

    const { id } = dataOf<AnimalDto>(await newAnimal(person).expect(201));
    const added = await newPhoto(person, `/animals/${id}/photos`, await picture());
    expect([added.status, errorOf(added).code]).toEqual([409, 'PHOTO_LIMIT_REACHED']);
  });

  it('never keep a loss from having its first photo', async () => {
    aDay();
    const { person } = await full('owner');
    const draft = dataOf<OwnerLostReport>(
      await newAnimal(person, '/lost-reports', { animal: { species: 'DOG' } }).expect(201),
    );
    const path = `/lost-reports/${draft.id}/photos`;

    await newPhoto(person, path, await picture()).expect(201);
    const second = await newPhoto(person, path, await picture());
    expect([second.status, errorOf(second).code]).toEqual([409, 'PHOTO_LIMIT_REACHED']);
  });

  it('can be replaced when full, and not added to one that had none', async () => {
    aDay();
    const { person, sightingId } = await full('keeper');
    const bare = dataOf<{ sighting: { id: string } }>(
      await person.report(seen(person)).then((response) => response),
    ).sighting.id;

    await putPhoto(person, sightingId).then((response) => expect(response.status).toBe(200));
    const added = await putPhoto(person, bare);
    expect([added.status, errorOf(added).code]).toEqual([409, 'PHOTO_LIMIT_REACHED']);

    await person.delete(`/sightings/${sightingId}/photo`).expect(204);
    await putPhoto(person, bare).then((response) => expect(response.status).toBe(200));
  });

  it('are not counted for a member when the shelter published them', async () => {
    aDay();
    const admin = await theAdmin();
    const member = await signed('volunteer');
    const { shelterId } = await foundShelter(world, admin, member);
    await takenIn(member, shelterId);
    await takenIn(member, shelterId);

    expect((await withPhoto(member)).status).toBe(201);
  });

  it('are not counted for whoever has no account', async () => {
    aDay();
    const passerby = world.person('passerby');

    for (let n = 0; n < 3; n += 1) await publishSeen(passerby);
  });
});

describe('a shelter the day it arrives', () => {
  it('records eighty animals with their photos', async () => {
    const admin = await theAdmin();
    const member = await signed('refuge');
    const { shelterId } = await foundShelter(world, admin, member);
    const animals = `/shelters/${shelterId}/animals`;
    const photo = await picture();

    const arrives = async () => {
      const made = await newAnimal(member, animals, { animal: { species: 'CAT' } }).expect(201);
      const { id } = dataOf<ShelterAnimal>(made);
      await Promise.all(
        [1, 2, 3].map(() => newPhoto(member, `${animals}/${id}/photos`, photo).expect(201)),
      );
    };
    for (let n = 0; n < 80; n += 4) {
      await Promise.all([arrives(), arrives(), arrives(), arrives()]);
    }
  }, 300_000);
});
