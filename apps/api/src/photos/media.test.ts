import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Readable } from 'node:stream';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from '../../test/app.js';
import type { TestApp } from '../../test/app.js';
import { PHOTO_PROCESSOR } from '../common/ports/photo-processor.port.js';
import type { PhotoProcessor } from '../common/ports/photo-processor.port.js';
import { PHOTO_STORAGE } from '../common/ports/photo-storage.port.js';
import type { PhotoStorage } from '../common/ports/photo-storage.port.js';
import { createIsolatedDatabase } from '../crypto/testing/isolated-database.js';
import type { IsolatedDatabase } from '../crypto/testing/isolated-database.js';
import type { Prisma } from '../generated/prisma/client.js';
import { ORPHAN_AGE_MS, OrphanPhotosClock } from './orphan-photos.clock.js';
import { canvas } from './testing/images.js';

let database: IsolatedDatabase;
let test: TestApp;
let storage: PhotoStorage;
let image: Buffer;
const directory = mkdtempSync(join(tmpdir(), 'media-'));
const server = () => request(test.app.getHttpServer());

beforeAll(async () => {
  database = await createIsolatedDatabase('media');
  process.env.PHOTO_DIR = directory;
  test = await createTestApp({ env: { DATABASE_URL: database.url } });
  storage = test.app.get<PhotoStorage>(PHOTO_STORAGE);
  const processor = test.app.get<PhotoProcessor>(PHOTO_PROCESSOR);
  image = (await processor.process(await canvas().jpeg().toBuffer())).variants.thumb;
}, 60_000);
afterAll(async () => {
  delete process.env.PHOTO_DIR;
  await test.app.close();
  await database.drop();
  rmSync(directory, { recursive: true, force: true });
}, 60_000);

const point = { exactLat: 37.38, exactLng: -6, publicLat: 37.381, publicLng: -6.001 };

type Owner = Pick<Prisma.PhotoUncheckedCreateInput, 'sightingId' | 'lostReportId' | 'animalId'>;

async function addPhoto(owner: Owner) {
  const storageKey = randomBytes(16).toString('hex');
  await storage.put(storageKey, 'thumb', image);
  const photo = await database.prisma.photo.create({
    data: { position: 1, width: 64, height: 48, byteSize: image.length, ...owner, storageKey },
  });
  return { id: photo.id, storageKey };
}

async function addSighting(data: Partial<Prisma.SightingUncheckedCreateInput> = {}) {
  const sighting = await database.prisma.sighting.create({
    data: {
      inCustody: false,
      species: 'DOG',
      occurredAt: new Date(Date.now() - 60_000),
      ...point,
      ...data,
    },
  });
  return { sightingId: sighting.id };
}

async function addAnimal(data: Partial<Prisma.AnimalUncheckedCreateInput> = {}) {
  const animal = await database.prisma.animal.create({ data: { species: 'CAT', ...data } });
  return { animalId: animal.id };
}

async function addShelter() {
  const requester = await database.prisma.user.create({
    data: { email: `${randomUUID()}@example.test` },
  });
  const shelter = await database.prisma.shelter.create({
    data: {
      name: 'Refugio de prueba',
      kind: 'RESCUE',
      address: 'Calle inventada 1',
      lat: 37.4,
      lng: -6,
      publicEmail: 'refugio@example.test',
    },
  });
  await database.prisma.verificationRequest.create({
    data: {
      requesterUserId: requester.id,
      shelterId: shelter.id,
      status: 'APPROVED',
      organisationName: 'Refugio de prueba',
      organisationKind: 'RESCUE',
      address: 'Calle inventada 1',
      lat: 37.4,
      lng: -6,
      contactEmail: 'refugio@example.test',
      resolvedAt: new Date(),
    },
  });
  return shelter.id;
}

const revoke = (shelterId: string) =>
  database.prisma.verificationRequest.update({
    where: { shelterId },
    data: { status: 'REVOKED', revocationReason: 'Motivo de prueba' },
  });

async function addReport(status: 'OPEN' | 'CLOSED' | 'DRAFT') {
  const { animalId } = await addAnimal({ species: 'DOG', status: 'LOST' });
  const owner = await database.prisma.user.create({
    data: { email: `${randomUUID()}@example.test` },
  });
  const report = await database.prisma.lostReport.create({
    data: {
      animalId,
      ownerUserId: owner.id,
      status,
      species: 'DOG',
      ...(status !== 'DRAFT' && {
        lostAt: new Date(Date.now() - 3_600_000),
        publishedAt: new Date(),
        locationSource: 'DEVICE',
        ...point,
      }),
      ...(status === 'CLOSED' && { closedAt: new Date(), closeReason: 'OTHER' }),
    },
  });
  return { lostReportId: report.id };
}

const url = (id: string, signed = false) => storage.urlFor(id, 'thumb', { signed });

async function expectPublic(id: string) {
  const response = await server().get(url(id)).expect(200);

  expect(response.body).toEqual(image);
  expect(response.headers).toMatchObject({
    'content-type': 'image/webp',
    'cache-control': 'public, no-cache',
    'x-content-type-options': 'nosniff',
    'cross-origin-resource-policy': 'cross-origin',
  });
}

async function expectPrivate(id: string) {
  const hidden = await server().get(url(id)).expect(404);
  expect(hidden.body).toMatchObject({ error: { code: 'NOT_FOUND' } });

  const signed = await server().get(url(id, true)).expect(200);
  expect(signed.headers['cache-control']).toBe('private, no-store');
}

describe('GET /api/v1/media/:photoId/:variant', () => {
  it('should show the photo of a listed sighting to anybody', async () => {
    await expectPublic((await addPhoto(await addSighting())).id);
  });

  it('should show the photo of an open report only while it is open', async () => {
    await expectPublic((await addPhoto(await addReport('OPEN'))).id);
    await expectPrivate((await addPhoto(await addReport('DRAFT'))).id);
    await expectPrivate((await addPhoto(await addReport('CLOSED'))).id);
  });

  it('should stop showing a photo once its sighting is taken down', async () => {
    const owner = await addSighting();
    const { id } = await addPhoto(owner);
    await expectPublic(id);
    const open = url(id, true);
    await server().get(open).expect(200);

    await database.prisma.sighting.update({
      where: { id: owner.sightingId },
      data: { status: 'WITHDRAWN', statusBeforeWithdrawal: 'ACTIVE', withdrawnAt: new Date() },
    });

    // Also from the address that was signed before.
    for (const address of [url(id), url(id, true), open]) await server().get(address).expect(404);
  });

  it('should say nothing new has to be sent while the copy is still allowed', async () => {
    const { id } = await addPhoto(await addSighting());
    const first = await server().get(url(id)).expect(200);

    await server().get(url(id)).set('If-None-Match', first.headers.etag!).expect(304);
  });

  it('should keep an animal profile private', async () => {
    await expectPrivate((await addPhoto(await addAnimal())).id);
  });

  it('should show an animal up for adoption while its shelter is public', async () => {
    const shelterId = await addShelter();
    const offered = await addPhoto(await addAnimal({ shelterId, status: 'ADOPTION_AVAILABLE' }));
    const kept = await addPhoto(await addAnimal({ shelterId, status: 'AT_SHELTER' }));
    const found = await addPhoto(
      await addSighting({ shelterId, inCustody: true, currentLocation: 'SHELTER' }),
    );

    await expectPublic(offered.id);
    await expectPublic(found.id);
    await expectPrivate(kept.id);

    await revoke(shelterId);

    await expectPrivate(offered.id);
    await expectPrivate(found.id);
  });

  it('should stop serving a deleted photo, even with a signed address', async () => {
    const { id } = await addPhoto(await addSighting());
    const signed = url(id, true);
    await database.prisma.photo.delete({ where: { id } });

    await server().get(signed).expect(404);
    await server().get(url(id)).expect(404);
  });

  it('should answer 404 to whatever is not a photo and a variant', async () => {
    const { id, storageKey } = await addPhoto(await addSighting());

    for (const path of [
      `/api/v1/media/${id}/huge`,
      `/api/v1/media/${id}/..%2F..%2Fsecret`,
      `/api/v1/media/${id}/thumb.webp`,
      `/api/v1/media/..%2F..%2Fetc/thumb`,
      `/api/v1/media/${storageKey}/thumb`,
      `/api/v1/media/${randomUUID()}/thumb`,
    ]) {
      await server().get(path).expect(404);
    }
    // The row exists but this size was never written.
    await server().get(`/api/v1/media/${id}/medium`).expect(404);
  });

  it('should not log or fail when the reader leaves early', async () => {
    const { id, storageKey } = await addPhoto(await addSighting());
    await storage.put(storageKey, 'original', Buffer.alloc(20 * 1024 * 1024));

    await new Promise<void>((resolve) => {
      const reader = server()
        .get(storage.urlFor(id, 'original', { signed: false }))
        .buffer(false)
        .parse((response: unknown) => {
          const stream = response as Readable;
          stream.once('data', () => {
            stream.destroy();
            resolve();
          });
        });
      reader.end(() => resolve());
    });
    await expect.poll(() => test.logs.join()).toContain('Photo not sent completely');
    await server().get(url(id)).expect(200);
  });
});

describe('OrphanPhotosClock', () => {
  const folderOf = (key: string) => join(directory, key.slice(0, 2), key);
  const age = (path: string) => {
    const past = new Date(Date.now() - 2 * ORPHAN_AGE_MS);
    utimesSync(path, past, past);
  };

  it('should remove only the old files that no row uses', async () => {
    const owner = await addSighting();
    const used = await addPhoto(owner);
    // A snapshot shares the files of the photo it was copied from.
    const orphan = randomBytes(16).toString('hex');
    const recent = randomBytes(16).toString('hex');
    await storage.put(orphan, 'thumb', image);
    await storage.put(recent, 'thumb', image);
    const temporary = join(directory, '.tmp', 'left-by-a-crash');
    const writing = join(directory, '.tmp', 'being-written');
    writeFileSync(temporary, 'half');
    writeFileSync(writing, 'half');
    [folderOf(used.storageKey), folderOf(orphan), temporary].forEach(age);
    writeFileSync(join(directory, 'stray-file'), 'ignored');

    const clock = test.app.get(OrphanPhotosClock);
    await clock.run(new Date());
    await clock.run(new Date());

    expect(existsSync(folderOf(used.storageKey))).toBe(true);
    expect(existsSync(folderOf(orphan))).toBe(false);
    expect(existsSync(folderOf(recent))).toBe(true);
    expect(readdirSync(join(directory, '.tmp'))).toEqual(['being-written']);
  });

  it('should remove the files once the rows that used them are gone', async () => {
    const owner = await addSighting();
    const { storageKey } = await addPhoto(owner);
    // Deleting the owner takes its rows with it, not its files.
    await database.prisma.sighting.delete({ where: { id: owner.sightingId } });
    age(folderOf(storageKey));

    await test.app.get(OrphanPhotosClock).run(new Date());

    expect(existsSync(folderOf(storageKey))).toBe(false);
  });

  it('should work through more folders than one batch', async () => {
    const keys = Array.from({ length: 520 }, () => randomBytes(16).toString('hex'));
    for (const key of keys) {
      await storage.put(key, 'thumb', Buffer.from('x'));
      age(folderOf(key));
    }

    await test.app.get(OrphanPhotosClock).run(new Date());

    expect(keys.filter((key) => existsSync(folderOf(key)))).toEqual([]);
  }, 30_000);
});
