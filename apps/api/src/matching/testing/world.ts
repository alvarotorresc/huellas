// Invented owners, reports and sightings for the tests of matching and matches.
// Each scene sits at its own point of the globe, so that test files running at
// once never find each other's rows. Not part of the build.
import { randomInt, randomUUID } from 'node:crypto';
import type { LatLng } from '@huellas/shared';
import type { ContactCrypto } from '../../common/ports/contact-crypto.port.js';
import { contactAad } from '../../crypto/encrypted-columns.js';
import type { PrismaClient, Prisma } from '../../generated/prisma/client.js';

const METERS_PER_DEGREE = 111_195;
export const HOUR = 60 * 60 * 1000;
export const ago = (hours: number) => new Date(Date.now() - hours * HOUR);

export function somewhere(): LatLng {
  return { lat: randomInt(-60_000, 60_000) / 1000, lng: randomInt(-170_000, 170_000) / 1000 };
}

export function north(from: LatLng, meters: number): LatLng {
  return { lat: from.lat + meters / METERS_PER_DEGREE, lng: from.lng };
}

/** A published zone for a test: not the exact point, and within its 500 m. */
const zoneOf = (exact: LatLng) => ({ ...north(exact, 230), lng: exact.lng + 0.001 });

/** A medium brown dog with a red collar, which scores 100 against itself. */
export const DOG = {
  species: 'DOG',
  size: 'MEDIUM',
  colors: ['BROWN'],
  collar: 'YES',
  collarColor: 'RED',
} as const satisfies Partial<Prisma.SightingUncheckedCreateInput>;

type ReportData = Partial<Prisma.LostReportUncheckedCreateInput> & { at?: LatLng };
type SightingData = Partial<Prisma.SightingUncheckedCreateInput> & {
  at?: LatLng;
  phone?: string;
  email?: string;
};

export class World {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly crypto: ContactCrypto,
    readonly here: LatLng = somewhere(),
  ) {}

  async user(data: Partial<Prisma.UserCreateInput> = {}): Promise<string> {
    const { id } = await this.prisma.user.create({
      data: { email: `${randomUUID()}@example.test`, ...data },
    });
    return id;
  }

  async report({ at = this.here, ...data }: ReportData = {}): Promise<{
    id: string;
    ownerUserId: string;
    animalId: string;
  }> {
    const ownerUserId = data.ownerUserId ?? (await this.user());
    const species = data.species ?? 'DOG';
    const animal = await this.prisma.animal.create({
      data: { species, status: 'LOST', owners: { create: { userId: ownerUserId } } },
    });
    const zone = zoneOf(at);
    const { id } = await this.prisma.lostReport.create({
      data: {
        ...DOG,
        animalId: animal.id,
        ownerUserId,
        status: 'OPEN',
        name: 'Toby',
        lostAt: ago(24),
        publishedAt: new Date(),
        exactLat: at.lat,
        exactLng: at.lng,
        publicLat: zone.lat,
        publicLng: zone.lng,
        ...data,
        species,
      },
    });
    await this.prisma.shortCode.create({ data: { code: shortCode(), lostReportId: id } });
    return { id, ownerUserId, animalId: animal.id };
  }

  /** With its contact, encrypted as the sightings module stores it. */
  async sighting({ at = this.here, phone, email, ...data }: SightingData = {}): Promise<string> {
    const zone = zoneOf(at);
    const id = data.id ?? randomUUID();
    await this.prisma.$transaction(async (tx) => {
      await tx.sighting.create({
        data: {
          ...DOG,
          // A shelter only reports the animals it holds.
          inCustody: data.shelterId != null,
          currentLocation: data.shelterId ? 'SHELTER' : undefined,
          occurredAt: ago(1),
          exactLat: at.lat,
          exactLng: at.lng,
          publicLat: zone.lat,
          publicLng: zone.lng,
          ...data,
          id,
        },
      });
      if (!phone && !email) return;
      const seal = (plain: string, column: string) =>
        this.crypto.encrypt(plain, contactAad('sighting_contacts', id, column));
      const sealedPhone = phone ? seal(phone, 'phone_ciphertext') : undefined;
      const sealedEmail = email ? seal(email, 'email_ciphertext') : undefined;
      await tx.sightingContact.create({
        data: {
          sightingId: id,
          phoneCiphertext: sealedPhone?.data,
          emailCiphertext: sealedEmail?.data,
          emailDigest: email ? this.crypto.digest(email) : undefined,
          keyVersion: (sealedPhone ?? sealedEmail)!.keyVersion,
        },
      });
    });
    return id;
  }

  async shelter({ verified = true } = {}): Promise<string> {
    const { id } = await this.prisma.shelter.create({
      data: {
        name: 'Refugio de prueba',
        kind: 'RESCUE',
        address: 'Calle Inventada 1',
        lat: this.here.lat,
        lng: this.here.lng,
        publicEmail: `${randomUUID()}@example.test`,
        publicPhone: '+34955000000',
      },
    });
    await this.prisma.verificationRequest.create({
      data: {
        requesterUserId: await this.user(),
        shelterId: id,
        status: verified ? 'APPROVED' : 'REQUESTED',
        organisationName: 'Refugio de prueba',
        organisationKind: 'RESCUE',
        address: 'Calle Inventada 1',
        lat: this.here.lat,
        lng: this.here.lng,
        contactEmail: `${randomUUID()}@example.test`,
      },
    });
    return id;
  }

  /** A suggestion as matching would have written it. */
  async match(
    lostReportId: string,
    sightingId: string,
    data: Partial<Prisma.MatchUncheckedCreateInput> = {},
  ): Promise<string> {
    const { id } = await this.prisma.match.create({
      data: {
        lostReportId,
        sightingId,
        origin: 'SUGGESTED',
        score: 80,
        pointsInPlay: 60,
        explanation: {
          minimal: false,
          matched: ['COLORS', 'SIZE', 'COLLAR'],
          partial: [],
          mismatched: [],
          distanceBand: 'LT_1',
          timeBand: 'SAME_DAY',
          chip: null,
        },
        ...data,
      },
    });
    return id;
  }

  /** The keys of the messages queued about a sighting or a report, with who gets them. */
  async messages(entityId: string) {
    const rows = await this.prisma.notification.findMany({
      where: { entityId },
      orderBy: { key: 'asc' },
    });
    return rows.map((row) => ({
      key: row.key,
      status: row.status,
      to: row.recipientUserId ?? row.recipientShelterId ?? row.recipientSightingId,
    }));
  }
}

const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const shortCode = () =>
  Array.from({ length: 6 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
