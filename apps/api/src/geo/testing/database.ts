// Invented data around a point, inside a transaction that is always rolled back,
// so that test files never see each other's rows. Not part of the build.
import { randomUUID } from 'node:crypto';
import type { LatLng } from '@huellas/shared';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../../generated/prisma/client.js';
import type { Prisma } from '../../generated/prisma/client.js';
import type { Tx } from '../../common/ports/tx.js';

export function testClient(): PrismaClient {
  const connectionString = process.env.DATABASE_URL;
  return new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
}

class Rollback extends Error {}

export async function rolledBack(
  prisma: PrismaClient,
  test: (tx: Tx) => Promise<void>,
): Promise<void> {
  try {
    await prisma.$transaction(
      async (tx) => {
        await test(tx);
        throw new Rollback();
      },
      { timeout: 60_000 },
    );
  } catch (error) {
    if (!(error instanceof Rollback)) throw error;
  }
}

/** The countryside of Soria, where no other test puts anything. */
export const HERE: LatLng = { lat: 41.76, lng: -2.47 };

const METERS_PER_DEGREE = 111_195;

export function north(meters: number, from: LatLng = HERE): LatLng {
  return { lat: from.lat + meters / METERS_PER_DEGREE, lng: from.lng };
}

/** A published zone for a test: not the exact point, and within its 500 m. */
const zoneOf = (exact: LatLng) => north(230, exact);

export const HOUR = 60 * 60 * 1000;
export const ago = (hours: number) => new Date(Date.now() - hours * HOUR);

export async function user(tx: Tx): Promise<string> {
  const { id } = await tx.user.create({ data: { email: `${randomUUID()}@example.test` } });
  return id;
}

type ReportData = Partial<Prisma.LostReportUncheckedCreateInput> & { at?: LatLng };

export async function report(tx: Tx, { at = HERE, ...data }: ReportData = {}): Promise<string> {
  const ownerUserId = data.ownerUserId ?? (await user(tx));
  const species = data.species ?? 'DOG';
  const animal = await tx.animal.create({ data: { species, status: 'LOST' } });
  const zone = zoneOf(at);
  const { id } = await tx.lostReport.create({
    data: {
      animalId: animal.id,
      status: 'OPEN',
      species,
      lostAt: ago(24),
      publishedAt: new Date(),
      exactLat: at.lat,
      exactLng: at.lng,
      publicLat: zone.lat,
      publicLng: zone.lng,
      ...data,
      ownerUserId,
    },
  });
  return id;
}

type SightingData = Partial<Prisma.SightingUncheckedCreateInput> & { at?: LatLng };

export async function sighting(tx: Tx, { at = HERE, ...data }: SightingData = {}): Promise<string> {
  const zone = zoneOf(at);
  const { id } = await tx.sighting.create({
    data: {
      species: 'DOG',
      inCustody: false,
      occurredAt: ago(1),
      exactLat: at.lat,
      exactLng: at.lng,
      publicLat: zone.lat,
      publicLng: zone.lng,
      ...data,
    },
  });
  return id;
}

export async function shelter(
  tx: Tx,
  {
    at = HERE,
    verified = true,
    frozen = false,
    name = 'Refugio de prueba',
    address = 'Calle Inventada 1',
  } = {},
): Promise<string> {
  const { id } = await tx.shelter.create({
    data: {
      name,
      kind: 'RESCUE',
      status: frozen ? 'FROZEN' : 'ACTIVE',
      address,
      lat: at.lat,
      lng: at.lng,
      publicEmail: `${randomUUID()}@example.test`,
    },
  });
  await tx.verificationRequest.create({
    data: {
      requesterUserId: await user(tx),
      shelterId: id,
      status: verified ? 'APPROVED' : 'REQUESTED',
      organisationName: 'Refugio de prueba',
      organisationKind: 'RESCUE',
      address: 'Calle Inventada 1',
      lat: at.lat,
      lng: at.lng,
      contactEmail: `${randomUUID()}@example.test`,
    },
  });
  return id;
}
