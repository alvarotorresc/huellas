// Invented people, animals and shelters for the messages to be about.
import { randomUUID, randomInt } from 'node:crypto';
import { ALPHABET } from '@huellas/shared';
import { contactAad } from '../../crypto/encrypted-columns.js';
import type { PrismaClient } from '../../generated/prisma/client.js';
import { crypto } from './harness.js';

const address = (who: string) => `${who}-${randomUUID()}@example.test`;
const point = { exactLat: 37.38, exactLng: -6, publicLat: 37.381, publicLng: -6.001 };
const shortCode = () =>
  Array.from({ length: 6 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');

export async function createUser(prisma: PrismaClient, data: object = {}) {
  return prisma.user.create({ data: { email: address('user'), ...data } });
}

export async function subscribe(prisma: PrismaClient, userId: string) {
  return prisma.deviceSession.create({
    data: {
      userId,
      tokenHash: randomUUID(),
      platform: 'WEB',
      pushChannel: 'WEB_PUSH',
      expiresAt: new Date(Date.now() + 86_400_000),
    },
  });
}

/** An owner with an open report, and somebody who saw the animal. */
export async function createWorld(
  prisma: PrismaClient,
  { name = 'Toby' }: { name?: string | null } = {},
) {
  const owner = await createUser(prisma);
  const animal = await prisma.animal.create({
    data: { species: 'DOG', name, status: 'LOST', owners: { create: { userId: owner.id } } },
  });
  const report = await prisma.lostReport.create({
    data: {
      animalId: animal.id,
      ownerUserId: owner.id,
      status: 'OPEN',
      species: 'DOG',
      name,
      lostAt: new Date(Date.now() - 3_600_000),
      publishedAt: new Date(),
      locationSource: 'DEVICE',
      ...point,
    },
  });
  const code = shortCode();
  await prisma.shortCode.create({ data: { code, lostReportId: report.id } });

  const sightingId = randomUUID();
  const sighterEmail = address('sighter');
  const aad = contactAad('sighting_contacts', sightingId, 'email_ciphertext');
  await prisma.sighting.create({
    data: {
      id: sightingId,
      inCustody: false,
      species: 'DOG',
      occurredAt: new Date(Date.now() - 60_000),
      ...point,
      contact: {
        create: {
          emailCiphertext: crypto.encrypt(sighterEmail, aad).data,
          emailDigest: crypto.digest(sighterEmail),
          keyVersion: 1,
        },
      },
    },
  });
  const match = await prisma.match.create({
    data: { sightingId, lostReportId: report.id, origin: 'SUGGESTED', score: 90 },
  });
  return { owner, animal, report, code, sightingId, sighterEmail, match };
}

export async function createShelter(prisma: PrismaClient, data: object = {}) {
  const requester = await createUser(prisma);
  const shelter = await prisma.shelter.create({
    data: {
      name: 'Refugio de prueba',
      kind: 'RESCUE',
      address: 'Calle inventada 1',
      lat: 37.4,
      lng: -6,
      publicEmail: address('shelter'),
      ...data,
    },
  });
  const verification = await prisma.verificationRequest.create({
    data: {
      requesterUserId: requester.id,
      shelterId: shelter.id,
      status: 'APPROVED',
      organisationName: 'Refugio de prueba',
      organisationKind: 'RESCUE',
      address: 'Calle inventada 1',
      lat: 37.4,
      lng: -6,
      contactEmail: shelter.publicEmail,
      resolvedAt: new Date(),
    },
  });
  return { shelter, verification, requester };
}

export async function createChallenge(
  prisma: PrismaClient,
  data: { kind?: 'LOGIN_CODE' | 'LOGIN_LINK' | 'EMAIL_CHANGE_CODE'; newEmail?: string } = {},
) {
  return prisma.authChallenge.create({
    data: {
      kind: 'LOGIN_CODE',
      email: address('login'),
      secretHash: 'hash',
      expiresAt: new Date(Date.now() + 600_000),
      ...data,
    },
  });
}
