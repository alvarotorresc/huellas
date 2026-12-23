import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from '../../test/app.js';
import type { TestApp } from '../../test/app.js';
import { ANIMAL_PORT } from '../common/ports/animal.port.js';
import type { AnimalPort } from '../common/ports/animal.port.js';
import { SHORT_CODE_PORT } from '../common/ports/short-code.port.js';
import type { ShortCodePort } from '../common/ports/short-code.port.js';
import type { Tx } from '../common/ports/tx.js';
import { PrismaService } from '../database/prisma.service.js';
import { rolledBack } from '../geo/testing/database.js';
import { AnimalsErasureStep } from './animals-erasure.step.js';
import { ShortCodes } from './short-codes.js';

let test: TestApp;
let prisma: PrismaService;
let animals: AnimalPort;

beforeAll(async () => {
  test = await createTestApp();
  prisma = test.app.get(PrismaService);
  animals = test.app.get<AnimalPort>(ANIMAL_PORT);
});
afterAll(async () => {
  await test.app.close();
});

const inDatabase = (run: (tx: Tx) => Promise<void>) => () => rolledBack(prisma, run);

const newUser = async (tx: Tx) =>
  (await tx.user.create({ data: { email: `${randomUUID()}@example.test` } })).id;

const find = (tx: Tx, id: string) =>
  tx.animal.findUniqueOrThrow({
    where: { id },
    include: { owners: true, photos: true, shortCode: true },
  });

async function shelter(tx: Tx): Promise<string> {
  const { id } = await tx.shelter.create({
    data: {
      name: 'Refugio de prueba',
      kind: 'RESCUE',
      address: 'Calle Inventada 1',
      lat: 37.39,
      lng: -6,
      publicEmail: 'refugio@example.test',
    },
  });
  return id;
}

/** Bytes that always spell the same code. */
const same = (size: number) => new Uint8Array(size);

describe('short codes', () => {
  it(
    'should skip a taken code and grow when the short ones keep colliding',
    inDatabase(async (tx) => {
      const codes = new ShortCodes(same);
      const [first, second] = [
        await tx.animal.create({ data: { species: 'DOG' } }),
        await tx.animal.create({ data: { species: 'CAT' } }),
      ];

      expect(await codes.assign(tx, { animalId: first.id })).toBe('22222');
      // The transaction is still usable after the collisions.
      expect(await codes.assign(tx, { animalId: second.id })).toBe('222222');
    }),
  );

  it(
    'should give up rather than loop when nothing is free',
    inDatabase(async (tx) => {
      const codes = new ShortCodes(same);
      const { id } = await tx.animal.create({ data: { species: 'DOG' } });
      await codes.assign(tx, { animalId: id });

      await expect(codes.assign(tx, { animalId: id })).rejects.toThrow('short code');
    }),
  );

  it(
    'should be offered to other modules as a port',
    inDatabase(async (tx) => {
      const userId = await newUser(tx);
      const animalId = await animals.createFromFields(tx, { species: 'DOG' }, userId);
      const { id } = await tx.lostReport.create({
        data: { animalId, ownerUserId: userId, species: 'DOG' },
      });

      const code = await test.app.get<ShortCodePort>(SHORT_CODE_PORT).assign(tx, {
        lostReportId: id,
      });

      expect(code).toMatch(/^[2-9A-HJKMNP-Z]{5}$/);
    }),
  );
});

describe('AnimalPort', () => {
  it(
    'should create an animal without an owner',
    inDatabase(async (tx) => {
      const id = await animals.createFromFields(tx, { species: 'CAT', colors: ['BLACK'] });

      expect(await find(tx, id)).toMatchObject({ status: 'AT_HOME', owners: [], photos: [] });
    }),
  );

  it(
    'should copy a sighting into an animal held by a shelter',
    inDatabase(async (tx) => {
      const shelterId = await shelter(tx);
      const { id: sightingId } = await tx.sighting.create({
        data: {
          species: 'DOG',
          inCustody: false,
          occurredAt: new Date(),
          exactLat: 37.3851,
          exactLng: -6.0031,
          publicLat: 37.3871,
          publicLng: -6.0031,
          colors: ['TAN'],
          size: 'LARGE',
          marks: ['TORN_EAR'],
          chipNumber: '941000000000002',
          comment: 'Junto al río',
          photos: {
            create: {
              position: 1,
              storageKey: 'a'.repeat(32),
              width: 10,
              height: 10,
              byteSize: 10,
              sensitive: true,
            },
          },
        },
      });

      const id = await animals.createFromSighting(tx, sightingId, shelterId);

      const animal = await find(tx, id);
      expect(animal).toMatchObject({
        status: 'AT_SHELTER',
        shelterId,
        species: 'DOG',
        colors: ['TAN'],
        size: 'LARGE',
        marks: ['TORN_EAR'],
        chipNumber: '941000000000002',
        name: null,
        owners: [],
        photos: [{ storageKey: 'a'.repeat(32), sensitive: false }],
      });
      expect(animal.shortCode).not.toBeNull();
    }),
  );

  it(
    'should not invent an animal from a sighting that does not exist',
    inDatabase(async (tx) => {
      await expect(
        animals.createFromSighting(tx, randomUUID(), await shelter(tx)),
      ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    }),
  );

  it(
    'should move a state only along the allowed paths',
    inDatabase(async (tx) => {
      const id = await animals.createFromFields(tx, { species: 'DOG' }, await newUser(tx));

      await animals.setStatus(tx, id, 'LOST', 'OWNER');
      expect((await find(tx, id)).status).toBe('LOST');

      await expect(animals.setStatus(tx, id, 'ADOPTED', 'OWNER')).rejects.toMatchObject({
        code: 'INVALID_TRANSITION',
      });
      await expect(animals.setStatus(tx, id, 'AT_HOME', 'ADMIN')).rejects.toMatchObject({
        code: 'INVALID_TRANSITION',
      });
      await expect(animals.setStatus(tx, randomUUID(), 'LOST', 'OWNER')).rejects.toMatchObject({
        code: 'NOT_FOUND',
      });
    }),
  );

  it(
    'should leave an emptied animal alone',
    inDatabase(async (tx) => {
      const id = await animals.createFromFields(tx, { species: 'DOG' });
      await tx.animal.update({ where: { id }, data: { anonymizedAt: new Date() } });

      await expect(animals.setStatus(tx, id, 'LOST', 'OWNER')).rejects.toMatchObject({
        code: 'ANIMAL_ANONYMIZED',
      });
    }),
  );
});

describe('deleting an account', () => {
  it(
    'should empty its animals and keep those somebody else also owns',
    inDatabase(async (tx) => {
      const [ana, bea] = [await newUser(tx), await newUser(tx)];
      const hers = await animals.createFromFields(
        tx,
        { species: 'DOG', name: 'Toby', chipNumber: '941000000000003' },
        ana,
      );
      const shared = await animals.createFromFields(tx, { species: 'CAT', name: 'Misu' }, ana);
      await tx.animalOwner.create({ data: { animalId: shared, userId: bea } });
      const step = test.app.get(AnimalsErasureStep);

      await step.erase(tx, ana);

      expect(step.order).toBe(40);
      expect(await find(tx, hers)).toMatchObject({ name: null, chipNumber: null, owners: [] });
      expect((await find(tx, hers)).anonymizedAt).not.toBeNull();
      expect(await find(tx, shared)).toMatchObject({
        name: 'Misu',
        anonymizedAt: null,
        owners: [{ userId: bea }],
      });
    }),
  );
});
