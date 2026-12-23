// The migration that moved the points already stored to the fixed grid must publish
// exactly what the application publishes from then on.
import { readFileSync } from 'node:fs';
import { publicPoint } from '@huellas/shared';
import type { LatLng } from '@huellas/shared';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createIsolatedDatabase } from '../../src/crypto/testing/isolated-database.js';
import type { IsolatedDatabase } from '../../src/crypto/testing/isolated-database.js';

const MIGRATION = new URL(
  '../../prisma/migrations/20261223180000_publish_grid_cells/migration.sql',
  import.meta.url,
);

const PLACES: LatLng[] = [
  { lat: 27.74, lng: -18.0 },
  { lat: 28.4636, lng: -16.2518 },
  { lat: 37.3851, lng: -6.0022 },
  { lat: 39.89, lng: 4.26 },
  { lat: 43.5337, lng: -7.0408 },
  { lat: 48.8566, lng: 2.3522 },
  { lat: -34.6037, lng: -58.3816 },
  ...Array.from({ length: 200 }, (_, i) => ({
    lat: 36 + ((i * 7) % 200) / 26,
    lng: -9 + ((i * 13) % 200) / 16,
  })),
];

/** A published point as it used to be: somewhere near, off the grid. */
const offGrid = ({ lat, lng }: LatLng) => ({ publicLat: lat + 0.002, publicLng: lng });

describe('moving the stored points to the grid', () => {
  let database: IsolatedDatabase;

  beforeAll(async () => {
    database = await createIsolatedDatabase('grid_migration');
  });

  afterAll(async () => {
    await database.drop();
  });

  async function migrate(): Promise<void> {
    const owner = new URL(process.env.MIGRATION_DATABASE_URL!);
    owner.pathname = new URL(database.url).pathname;
    const client = new pg.Client({ connectionString: owner.href });
    await client.connect();
    try {
      await client.query(readFileSync(MIGRATION, 'utf8'));
    } finally {
      await client.end();
    }
  }

  it('should publish what the application would, and keep the triggers on', async () => {
    const { prisma } = database;
    for (const place of PLACES) {
      await prisma.sighting.create({
        data: {
          species: 'DOG',
          inCustody: false,
          occurredAt: new Date(),
          exactLat: place.lat,
          exactLng: place.lng,
          ...offGrid(place),
        },
      });
    }
    const animal = await prisma.animal.create({ data: { species: 'DOG' } });
    const owner = await prisma.user.create({ data: {} });
    const draft = await prisma.lostReport.create({
      data: {
        animalId: animal.id,
        ownerUserId: owner.id,
        species: 'DOG',
        exactLat: PLACES[2]!.lat,
        exactLng: PLACES[2]!.lng,
        ...offGrid(PLACES[2]!),
      },
    });
    // The real place of this one is gone: its old published point stands for it.
    const erased = await prisma.sighting.create({
      data: {
        species: 'CAT',
        inCustody: false,
        occurredAt: new Date(),
        anonymizedAt: new Date(),
        publicLat: PLACES[3]!.lat,
        publicLng: PLACES[3]!.lng,
      },
    });

    await migrate();

    const sightings = await prisma.sighting.findMany({ where: { species: 'DOG' } });
    expect(sightings).toHaveLength(PLACES.length);
    for (const row of sightings) {
      const zone = publicPoint({ lat: row.exactLat!, lng: row.exactLng! });
      expect(row.publicLat).toBeCloseTo(zone.lat, 9);
      expect(row.publicLng).toBeCloseTo(zone.lng, 9);
    }
    const report = await prisma.lostReport.findUniqueOrThrow({ where: { id: draft.id } });
    expect(report.publicLat).toBeCloseTo(publicPoint(PLACES[2]!).lat, 9);
    const gone = await prisma.sighting.findUniqueOrThrow({ where: { id: erased.id } });
    expect(gone.publicLng).toBeCloseTo(publicPoint(PLACES[3]!).lng, 9);

    await expect(
      prisma.sighting.update({ where: { id: erased.id }, data: { publicLat: 40 } }),
    ).rejects.toThrow(/trg_public_point_frozen/);
  });
});
