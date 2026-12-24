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
import { createWorld, dataOf, errorOf, minutesFromNow, picture } from '../journeys/world.js';
import type { Person, World } from '../journeys/world.js';
import { administrator, foundShelter } from '../shelters/kit.js';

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

describe('a shelter the day it arrives', () => {
  it('records eighty animals with their photos', async () => {
    const admin = await administrator(world);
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
