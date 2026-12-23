// One encrypted value in every column that holds one, with invented data.
import { randomUUID } from 'node:crypto';
import type { PrismaClient } from '../../generated/prisma/client.js';
import type { AesContactCrypto } from '../aes-contact-crypto.js';
import { contactAad } from '../encrypted-columns.js';

export const PHONE = '+34600111222';
export const EMAIL = 'finder@example.test';

export async function seedEncryptedRows(prisma: PrismaClient, crypto: AesContactCrypto) {
  const userId = randomUUID();
  const sightingId = randomUUID();
  const reportId = randomUUID();
  const waitlistId = randomUUID();
  const seal = (table: string, id: string, column: string, value: string) =>
    crypto.encrypt(value, contactAad(table, id, column)).data;
  const keyVersion = crypto.activeVersion;

  await prisma.user.create({ data: { id: userId, email: `${userId}@example.test` } });
  await prisma.sighting.create({
    data: {
      id: sightingId,
      inCustody: false,
      species: 'DOG',
      occurredAt: new Date(Date.now() - 60_000),
      exactLat: 37.38,
      exactLng: -6,
      publicLat: 37.381,
      publicLng: -6.001,
      contact: {
        create: {
          phoneCiphertext: seal('sighting_contacts', sightingId, 'phone_ciphertext', PHONE),
          emailCiphertext: seal('sighting_contacts', sightingId, 'email_ciphertext', EMAIL),
          emailDigest: crypto.digest(EMAIL),
          keyVersion,
        },
      },
    },
  });
  await prisma.lostReport.create({
    data: {
      id: reportId,
      species: 'DOG',
      owner: { connect: { id: userId } },
      animal: { create: { species: 'DOG' } },
      ownerPhoneCiphertext: seal('lost_reports', reportId, 'owner_phone_ciphertext', PHONE),
      ownerPhoneKeyVersion: keyVersion,
    },
  });
  await prisma.adminSecondFactor.create({
    data: {
      userId,
      secretCiphertext: seal('admin_second_factors', userId, 'secret_ciphertext', 'JBSWY3DPEHPK'),
      keyVersion,
    },
  });
  await prisma.signupWaitlistEntry.create({
    data: {
      id: waitlistId,
      emailCiphertext: seal('signup_waitlist_entries', waitlistId, 'email_ciphertext', EMAIL),
      emailDigest: crypto.digest(`${waitlistId}@example.test`),
      keyVersion,
    },
  });
  return { userId, sightingId, reportId, waitlistId };
}
