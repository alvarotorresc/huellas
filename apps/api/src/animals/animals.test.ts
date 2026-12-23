import { randomUUID } from 'node:crypto';
import type { AnimalDto, PhotoDto } from '@huellas/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from '../../test/app.js';
import type { TestApp } from '../../test/app.js';
import { fakeSessions, TEST_USER_HEADER } from '../common/testing/fake-sessions.js';
import { PrismaService } from '../database/prisma.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { fakePhotos, storedKeys } from './testing/fake-photos.js';

let test: TestApp;
let prisma: PrismaService;

beforeAll(async () => {
  test = await createTestApp({
    overrides: [...fakeSessions.overrides, ...fakePhotos.overrides],
  });
  prisma = test.app.get(PrismaService);
});
afterAll(async () => {
  await test.app.close();
});

async function newUser(): Promise<string> {
  const { id } = await prisma.user.create({ data: { email: `${randomUUID()}@example.test` } });
  return id;
}

type Method = 'get' | 'post' | 'patch' | 'delete';

function call(userId: string, method: Method, path: string) {
  return request(test.app.getHttpServer())
    [method](`/api/v1/animals${path}`)
    .set(TEST_USER_HEADER, userId);
}

async function create(userId: string, fields: object = {}): Promise<AnimalDto> {
  const response = await call(userId, 'post', '')
    .set('Idempotency-Key', randomUUID())
    .send({ species: 'DOG', ...fields })
    .expect(201);
  return (response.body as { data: AnimalDto }).data;
}

function upload(userId: string, animalId: string, content = 'image of a dog', key = randomUUID()) {
  return call(userId, 'post', `/${animalId}/photos`)
    .set('Idempotency-Key', key)
    .attach('file', Buffer.from(content), 'toby.jpg');
}

async function addPhoto(userId: string, animalId: string): Promise<PhotoDto> {
  const response = await upload(userId, animalId, `image ${randomUUID()}`).expect(201);
  return (response.body as { data: PhotoDto }).data;
}

const storageKeyOf = async (photoId: string) =>
  (await prisma.photo.findUniqueOrThrow({ where: { id: photoId } })).storageKey;

/** A report of the animal as the reports module would leave it. */
async function report(
  animalId: string,
  ownerUserId: string,
  data: Partial<Prisma.LostReportUncheckedCreateInput> = {},
): Promise<string> {
  const { id } = await prisma.lostReport.create({
    data: {
      animalId,
      ownerUserId,
      status: 'OPEN',
      species: 'DOG',
      name: 'Toby',
      chipNumber: '941000000000001',
      marksNote: 'Responde a Tobi',
      areaLabel: 'Calle Betis 12, Sevilla',
      colors: ['BROWN'],
      size: 'MEDIUM',
      lostAt: new Date(Date.now() - 1000 * 60),
      publishedAt: new Date(),
      exactLat: 37.3851,
      exactLng: -6.0031,
      publicLat: 37.3871,
      publicLng: -6.0031,
      locationSource: 'DEVICE',
      ownerPhoneCiphertext: Buffer.from([1, 2, 3]),
      ownerPhoneKeyVersion: 1,
      ...data,
    },
  });
  return id;
}

const closed = { status: 'CLOSED', closedAt: new Date(), closeReason: 'FOUND' } as const;

describe('POST /animals', () => {
  it('should create a profile at home, with its own code, for whoever asks', async () => {
    const userId = await newUser();

    const animal = await create(userId, {
      name: ' Toby ',
      colors: ['BROWN', 'WHITE'],
      collar: 'YES',
      collarColor: 'OTHER',
      marks: ['LIMPS'],
      chipNumber: '941 000 000 000 001',
      breedKey: 'beagle',
    });

    expect(animal).toMatchObject({
      code: expect.stringMatching(/^H-[2-9A-HJKMNP-Z]{5}$/) as string,
      status: 'AT_HOME',
      name: 'Toby',
      size: null,
      chipNumber: '941000000000001',
      photos: [],
      reports: [],
    });
    expect(await prisma.animalOwner.findMany({ where: { animalId: animal.id } })).toMatchObject([
      { userId },
    ]);
  });

  it('should create one profile however many times the request arrives', async () => {
    const userId = await newUser();
    const key = randomUUID();
    const send = (name: string) =>
      call(userId, 'post', '').set('Idempotency-Key', key).send({ species: 'CAT', name });

    const first = await send('Misu').expect(201);
    const second = await send('Misu').expect(201);
    const other = await send('Nala').expect(409);

    expect(second.body).toEqual(first.body);
    expect(other.body).toMatchObject({ error: { code: 'IDEMPOTENCY_KEY_REUSED' } });
    expect(await prisma.animal.count({ where: { owners: { some: { userId } } } })).toBe(1);
  });

  it('should ask for the idempotency key', async () => {
    const response = await call(await newUser(), 'post', '')
      .send({ species: 'DOG' })
      .expect(400);

    expect(response.body).toMatchObject({ error: { code: 'IDEMPOTENCY_KEY_REQUIRED' } });
  });

  it.each([
    [{ name: 'Toby' }, 'VALIDATION_ERROR', 'species'],
    [{ species: 'DOG', status: 'LOST' }, 'VALIDATION_ERROR', 'status'],
    [{ species: 'CAT', breedKey: 'beagle' }, 'VALIDATION_ERROR', 'breedKey'],
    [{ species: 'DOG', collarColor: 'BLACK' }, 'VALIDATION_ERROR', 'collarColor'],
    [{ species: 'DOG', name: 'Toby 612345678' }, 'CONTACT_IN_TEXT', 'name'],
    [{ species: 'DOG', marksNote: 'ana@example.org' }, 'CONTACT_IN_TEXT', 'marksNote'],
  ])('should refuse %o with %s', async (body, code, field) => {
    const response = await call(await newUser(), 'post', '')
      .set('Idempotency-Key', randomUUID())
      .send(body)
      .expect(400);

    expect(response.body).toMatchObject({ error: { code, details: [{ field }] } });
  });
});

describe('access', () => {
  it('should ask for a session', async () => {
    const response = await request(test.app.getHttpServer()).get('/api/v1/animals').expect(401);

    expect(response.body).toMatchObject({ error: { code: 'UNAUTHORIZED' } });
  });

  it('should list only the animals of whoever asks', async () => {
    const [ana, bea] = [await newUser(), await newUser()];
    const first = await create(ana);
    const second = await create(ana, { species: 'CAT' });
    await create(bea);

    const response = await call(ana, 'get', '').expect(200);

    expect((response.body as { data: AnimalDto[] }).data.map((a) => a.id)).toEqual([
      first.id,
      second.id,
    ]);
  });

  it("should answer about somebody else's animal as if it did not exist", async () => {
    const [ana, bea] = [await newUser(), await newUser()];
    const { id } = await create(ana, { name: 'Toby' });
    const photo = await addPhoto(ana, id);
    const attempts = [
      call(bea, 'get', `/${id}`),
      call(bea, 'patch', `/${id}`).send({ name: 'Mine' }),
      call(bea, 'delete', `/${id}`),
      upload(bea, id),
      call(bea, 'patch', `/${id}/photos/${photo.id}`).send({ focal: { x: 0, y: 0 } }),
      call(bea, 'delete', `/${id}/photos/${photo.id}`),
      call(bea, 'get', `/${randomUUID()}`),
    ];

    for (const attempt of attempts) {
      const response = await attempt.expect(404);
      expect(response.body).toEqual({
        error: { code: 'NOT_FOUND', message: 'No hemos encontrado lo que buscas.' },
      });
    }
    // Nothing of it changed.
    const mine = await call(ana, 'get', `/${id}`).expect(200);
    expect(mine.body).toMatchObject({ data: { name: 'Toby', photos: [{ focal: { x: 0.5 } }] } });
  });

  it('should not let a photo of one animal be changed through another', async () => {
    const ana = await newUser();
    const [first, second] = [await create(ana), await create(ana)];
    const photo = await addPhoto(ana, first.id);

    await call(ana, 'delete', `/${second.id}/photos/${photo.id}`).expect(404);
  });
});

describe('GET /animals/:id', () => {
  it('should tell the history of the animal, newest first', async () => {
    const userId = await newUser();
    const { id } = await create(userId);
    const old = await report(id, userId, closed);
    await prisma.shortCode.create({ data: { code: '8QW7K', lostReportId: old } });
    const draft = await report(id, userId, { status: 'DRAFT', lostAt: null, publishedAt: null });

    const response = await call(userId, 'get', `/${id}`).expect(200);

    expect((response.body as { data: AnimalDto }).data.reports).toEqual([
      { id: draft, code: null, status: 'DRAFT', lostAt: null },
      { id: old, code: 'H-8QW7K', status: 'CLOSED', lostAt: expect.any(String) as string },
    ]);
  });
});

describe('PATCH /animals/:id', () => {
  it('should change what is sent and leave the reports as they were', async () => {
    const userId = await newUser();
    const { id } = await create(userId, { name: 'Toby', size: 'SMALL', colors: ['BROWN'] });
    const reportId = await report(id, userId);

    const response = await call(userId, 'patch', `/${id}`)
      .send({ name: 'Tobi', colors: ['BLACK'] })
      .expect(200);

    expect(response.body).toMatchObject({
      data: { name: 'Tobi', size: 'SMALL', colors: ['BLACK'] },
    });
    expect(await prisma.lostReport.findUniqueOrThrow({ where: { id: reportId } })).toMatchObject({
      name: 'Toby',
      colors: ['BROWN'],
    });
  });

  it('should drop the collar colour with the collar, and the breed with the species', async () => {
    const userId = await newUser();
    const { id } = await create(userId, {
      collar: 'YES',
      collarColor: 'BLACK',
      breedKey: 'beagle',
    });

    const response = await call(userId, 'patch', `/${id}`)
      .send({ species: 'CAT', collar: 'NO' })
      .expect(200);

    expect(response.body).toMatchObject({
      data: { species: 'CAT', collar: 'NO', collarColor: null, breedKey: null },
    });
  });

  it('should check the edit against what is already there', async () => {
    const userId = await newUser();
    const { id } = await create(userId, { species: 'CAT' });

    const response = await call(userId, 'patch', `/${id}`).send({ breedKey: 'beagle' }).expect(400);

    expect(response.body).toMatchObject({ error: { details: [{ field: 'breedKey' }] } });
  });
});

describe('photos', () => {
  it('should keep up to three, with signed addresses', async () => {
    const userId = await newUser();
    const { id } = await create(userId);

    const first = await addPhoto(userId, id);
    await addPhoto(userId, id);
    await addPhoto(userId, id);
    const before = storedKeys().size;
    const refused = await upload(userId, id).expect(409);

    expect(refused.body).toMatchObject({ error: { code: 'PHOTO_LIMIT_REACHED' } });
    expect(storedKeys().size).toBe(before);
    expect(first).toMatchObject({
      urls: {
        thumb: `/api/media/${first.id}/thumb?signed=true`,
        full: `/api/media/${first.id}/original?signed=true`,
      },
      width: 1600,
      height: 1200,
      focal: { x: 0.5, y: 0.5 },
      sensitive: false,
    });
  });

  it('should keep the face where the upload says', async () => {
    const userId = await newUser();
    const { id } = await create(userId);

    const response = await upload(userId, id).field('focalX', '0.25').field('focalY', '0.75');

    expect(response.body).toMatchObject({ data: { focal: { x: 0.25, y: 0.75 } } });
  });

  it('should store one photo however many times the upload arrives', async () => {
    const userId = await newUser();
    const { id } = await create(userId);
    const key = randomUUID();
    const before = storedKeys().size;

    const first = await upload(userId, id, 'image one', key).expect(201);
    const second = await upload(userId, id, 'image one', key).expect(201);
    const other = await upload(userId, id, 'image two', key).expect(409);

    expect((second.body as { data: PhotoDto }).data.id).toBe(
      (first.body as { data: PhotoDto }).data.id,
    );
    expect(other.body).toMatchObject({ error: { code: 'IDEMPOTENCY_KEY_REUSED' } });
    expect(storedKeys().size).toBe(before + 1);
  });

  it('should refuse what is not an image, and an upload without a file', async () => {
    const userId = await newUser();
    const { id } = await create(userId);

    const notImage = await upload(userId, id, '<html>').expect(415);
    const empty = await call(userId, 'post', `/${id}/photos`)
      .set('Idempotency-Key', randomUUID())
      .field('focalX', '0.5')
      .expect(400);

    expect(notImage.body).toMatchObject({ error: { code: 'UNSUPPORTED_MEDIA' } });
    expect(empty.body).toMatchObject({ error: { details: [{ field: 'file' }] } });
  });

  it('should refuse a file that is too large', async () => {
    const userId = await newUser();
    const { id } = await create(userId);

    const response = await upload(userId, id, `image${'a'.repeat(8 * 1024 * 1024)}`).expect(413);

    expect(response.body).toMatchObject({ error: { code: 'PAYLOAD_TOO_LARGE' } });
  });

  it('should reorder by swapping and move the focal point', async () => {
    const userId = await newUser();
    const { id } = await create(userId);
    const first = await addPhoto(userId, id);
    const second = await addPhoto(userId, id);

    await call(userId, 'patch', `/${id}/photos/${second.id}`)
      .send({ position: 1, focal: { x: 0.1, y: 0.9 } })
      .expect(200);

    const response = await call(userId, 'get', `/${id}`).expect(200);
    expect((response.body as { data: AnimalDto }).data.photos).toMatchObject([
      { id: second.id, focal: { x: 0.1, y: 0.9 } },
      { id: first.id },
    ]);
  });

  it('should delete the files only when no other photo uses them', async () => {
    const userId = await newUser();
    const { id } = await create(userId);
    const shared = await addPhoto(userId, id);
    const own = await addPhoto(userId, id);
    const [sharedKey, ownKey] = [await storageKeyOf(shared.id), await storageKeyOf(own.id)];
    // A report copies the photos of its animal: new rows over the same files.
    await prisma.photo.create({
      data: {
        lostReportId: await report(id, userId, closed),
        position: 1,
        storageKey: sharedKey,
        width: 10,
        height: 10,
        byteSize: 10,
      },
    });

    await call(userId, 'delete', `/${id}/photos/${shared.id}`).expect(204);
    await call(userId, 'delete', `/${id}/photos/${own.id}`).expect(204);

    expect(storedKeys()).toContain(sharedKey);
    expect(storedKeys()).not.toContain(ownKey);
  });
});

describe('DELETE /animals/:id', () => {
  it('should really delete a profile with nothing behind it, but never reuse its code', async () => {
    const userId = await newUser();
    const animal = await create(userId);
    const storageKey = await storageKeyOf((await addPhoto(userId, animal.id)).id);

    await call(userId, 'delete', `/${animal.id}`).expect(204);

    expect(await prisma.animal.findUnique({ where: { id: animal.id } })).toBeNull();
    expect(await prisma.shortCode.findUnique({ where: { code: animal.code.slice(2) } })).toEqual(
      expect.objectContaining({ animalId: null }),
    );
    expect(storedKeys()).not.toContain(storageKey);
  });

  it('should take a draft away with the profile', async () => {
    const userId = await newUser();
    const { id } = await create(userId);
    const draft = await report(id, userId, { status: 'DRAFT', publishedAt: null });

    await call(userId, 'delete', `/${id}`).expect(204);

    expect(await prisma.lostReport.findUnique({ where: { id: draft } })).toBeNull();
    expect(await prisma.animal.findUnique({ where: { id } })).toBeNull();
  });

  it('should refuse while a report is open, and say which one', async () => {
    const userId = await newUser();
    const { id } = await create(userId);
    const reportId = await report(id, userId);

    const response = await call(userId, 'delete', `/${id}`).expect(409);

    expect(response.body).toMatchObject({
      error: { code: 'ANIMAL_HAS_OPEN_REPORT', details: { reportId } },
    });
    expect(await prisma.animal.count({ where: { id } })).toBe(1);
  });

  it('should empty the profile and its reports of personal data', async () => {
    const userId = await newUser();
    const animal = await create(userId, {
      name: 'Toby',
      size: 'MEDIUM',
      sex: 'MALE',
      colors: ['BROWN'],
      chipNumber: '941000000000001',
      marksNote: 'Responde a Tobi',
    });
    const storageKey = await storageKeyOf((await addPhoto(userId, animal.id)).id);
    const ids = [
      await report(animal.id, userId, closed),
      await report(animal.id, userId, { status: 'ARCHIVED', archivedAt: new Date() }),
    ];
    await prisma.photo.create({
      data: {
        lostReportId: ids[0],
        position: 1,
        storageKey,
        width: 10,
        height: 10,
        byteSize: 10,
      },
    });

    await call(userId, 'delete', `/${animal.id}`).expect(204);

    const row = await prisma.animal.findUniqueOrThrow({
      where: { id: animal.id },
      include: { owners: true, photos: true, shortCode: true },
    });
    expect(row).toMatchObject({
      species: 'DOG',
      size: 'MEDIUM',
      sex: 'MALE',
      colors: ['BROWN'],
      name: null,
      chipNumber: null,
      marksNote: null,
      owners: [],
      photos: [],
      shortCode: { code: animal.code.slice(2) },
    });
    expect(row.anonymizedAt).not.toBeNull();

    const reports = await prisma.lostReport.findMany({
      where: { id: { in: ids } },
      include: { photos: true },
    });
    expect(reports).toHaveLength(2);
    for (const emptied of reports) {
      expect(emptied).toMatchObject({
        ownerUserId: null,
        name: null,
        chipNumber: null,
        marksNote: null,
        areaLabel: null,
        ownerPhoneCiphertext: null,
        ownerPhoneKeyVersion: null,
        exactLat: null,
        exactLng: null,
        locationSource: null,
        photos: [],
        // What still describes the case without pointing at anybody.
        species: 'DOG',
        colors: ['BROWN'],
        size: 'MEDIUM',
        publicLat: 37.3871,
        publicLng: -6.0031,
      });
      expect(emptied.anonymizedAt).not.toBeNull();
      expect(emptied.lostAt).not.toBeNull();
    }
    const [geo] = await prisma.$queryRaw<{ exact: number }[]>`
      SELECT count(exact_geo)::int AS exact FROM lost_reports WHERE animal_id = ${animal.id}::uuid`;
    expect(geo?.exact).toBe(0);
    expect(storedKeys()).not.toContain(storageKey);
    // Nobody can reach it any more.
    await call(userId, 'get', `/${animal.id}`).expect(404);
    const listed = await call(userId, 'get', '').expect(200);
    expect(listed.body).toEqual({ data: [] });
  });
});
