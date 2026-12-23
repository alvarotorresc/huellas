import { Controller, Post } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CONSTRAINT_ERRORS, fromConstraintViolation } from '../src/common/constraint-errors.js';
import { PrismaService } from '../src/database/prisma.service.js';
import type { Prisma } from '../src/generated/prisma/client.js';
import { createTestApp } from './app.js';
import type { TestApp } from './app.js';

// Other test files write sightings in the same database: these are told apart.
const SAMPLE_AREA = 'constraint sample';
const sightingWithoutContact = {
  areaLabel: SAMPLE_AREA,
  inCustody: true,
  currentLocation: 'HOME',
  species: 'DOG',
  occurredAt: new Date(),
  exactLat: 37,
  exactLng: -6,
  publicLat: 37,
  publicLng: -6,
} as const;

@Controller('samples')
class SampleController {
  constructor(private readonly prisma: PrismaService) {}

  // The contact rule is deferred, so it fails at COMMIT, outside any Prisma query.
  @Post()
  async create(): Promise<void> {
    await this.prisma.$transaction((tx) => tx.sighting.create({ data: sightingWithoutContact }));
  }
}

describe('constraint errors', () => {
  let test: TestApp;
  let prisma: PrismaService;

  beforeAll(async () => {
    test = await createTestApp({ controllers: [SampleController] });
    prisma = test.app.get(PrismaService);
  });
  afterAll(async () => {
    await test.app.close();
  });

  /** The error of a write that the database refuses, with nothing left behind. */
  async function refusal(write: (tx: Prisma.TransactionClient) => Promise<unknown>) {
    const error: unknown = await prisma
      .$transaction(async (tx) => {
        await write(tx);
        throw new Error('The write was accepted');
      })
      .catch((reason: unknown) => reason);
    return fromConstraintViolation(error);
  }

  it('should decide an answer for every constraint and trigger of the database', async () => {
    const rows = await prisma.$queryRaw<{ name: string }[]>`
      SELECT conname::text AS name FROM pg_constraint WHERE conname LIKE 'ck\\_%'
      UNION SELECT c.relname::text FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid
      WHERE c.relnamespace = 'public'::regnamespace AND i.indisunique AND NOT i.indisprimary
      UNION SELECT (regexp_matches(prosrc, 'reject\\(''(trg_\\w+)''', 'g'))[1]
      FROM pg_proc WHERE pronamespace = 'public'::regnamespace`;

    expect(Object.keys(CONSTRAINT_ERRORS).sort()).toEqual(rows.map((row) => row.name).sort());
  });

  it('should translate a unique index', async () => {
    const answer = await refusal(async (tx) => {
      const user = await tx.user.create({ data: {} });
      const animal = await tx.animal.create({ data: { species: 'DOG' } });
      const report = {
        animalId: animal.id,
        ownerUserId: user.id,
        species: 'DOG',
        status: 'OPEN',
        lostAt: new Date(),
        publishedAt: new Date(),
        exactLat: 37,
        exactLng: -6,
        publicLat: 37,
        publicLng: -6,
      } as const;
      await tx.lostReport.create({ data: report });
      await tx.lostReport.create({ data: report });
    });

    expect(answer).toMatchObject({ code: 'ANIMAL_HAS_OPEN_REPORT', status: 409 });
  });

  it('should translate a check constraint hit by a raw statement', async () => {
    const answer = await refusal(async (tx) => {
      const user = await tx.user.create({ data: {} });
      await tx.$executeRaw`
        INSERT INTO alert_zones (id, user_id, slot, name, lat, lng, radius_meters)
        VALUES (gen_random_uuid(), ${user.id}::uuid, 4, 'x', 37, -6, 1000)`;
    });

    expect(answer).toMatchObject({ code: 'ZONE_LIMIT_REACHED', status: 409 });
  });

  it('should translate a trigger', async () => {
    const answer = await refusal(async (tx) => {
      const sighting = await tx.sighting.create({
        data: { ...sightingWithoutContact, inCustody: false, currentLocation: null },
      });
      await tx.sighting.update({
        where: { id: sighting.id },
        data: { status: 'CLOSED', closedAt: new Date(), closeCause: 'AUTHOR' },
      });
      await tx.sighting.update({
        where: { id: sighting.id },
        data: { status: 'ACTIVE', closedAt: null, closeCause: null },
      });
    });

    expect(answer).toMatchObject({ code: 'INVALID_TRANSITION', status: 409 });
  });

  it('should leave a defect of the service as an unexpected error', async () => {
    const answer = await refusal((tx) => tx.user.create({ data: { email: 'A@example.test' } }));

    expect(answer).toBeUndefined();
  });

  it('should answer a refused request with its code and log the constraint only', async () => {
    const response = await request(test.app.getHttpServer()).post('/api/samples').expect(400);

    expect(response.body).toEqual({
      error: {
        code: 'CONTACT_REQUIRED',
        message: 'Si tienes al animal contigo, deja un teléfono o un correo.',
      },
    });
    expect(test.logs.join()).toContain('"constraint":"trg_custody_requires_contact"');
    expect(await prisma.sighting.count({ where: { areaLabel: SAMPLE_AREA } })).toBe(0);
  });
});
