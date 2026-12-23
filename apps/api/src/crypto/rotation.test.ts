import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AesContactCrypto } from './aes-contact-crypto.js';
import {
  addContactKey,
  generateContactKeys,
  readContactKeysFile,
  removeContactKey,
  writeContactKeysFile,
} from './contact-keys.js';
import {
  ENCRYPTED_COLUMNS,
  contactAad,
  rotateContactKeys,
  verifyContactKeys,
} from './encrypted-columns.js';
import { EMAIL, PHONE, seedEncryptedRows } from './testing/encrypted-rows.js';
import { createIsolatedDatabase } from './testing/isolated-database.js';
import type { IsolatedDatabase } from './testing/isolated-database.js';

let database: IsolatedDatabase;
const directory = mkdtempSync(join(tmpdir(), 'custody-'));
const before = generateContactKeys();
const after = addContactKey(before);
const oldCrypto = new AesContactCrypto(before);
const newCrypto = new AesContactCrypto(after);

beforeAll(async () => {
  database = await createIsolatedDatabase('rotation');
}, 60_000);
afterAll(async () => {
  await database.drop();
  rmSync(directory, { recursive: true, force: true });
}, 60_000);
beforeEach(async () => {
  const { prisma } = database;
  await prisma.adminSecondFactor.deleteMany();
  await prisma.signupWaitlistEntry.deleteMany();
  await prisma.lostReport.deleteMany();
  await prisma.sighting.deleteMany();
});

const contactOf = (sightingId: string) =>
  database.prisma.sightingContact.findUniqueOrThrow({ where: { sightingId } });

describe('the list of encrypted columns', () => {
  it('should name every encrypted column of the database', async () => {
    const rows = await database.prisma.$queryRaw<{ name: string }[]>`
      SELECT table_name || '.' || column_name AS name FROM information_schema.columns
      WHERE table_schema = 'public' AND column_name LIKE '%ciphertext' ORDER BY 1`;

    const listed = ENCRYPTED_COLUMNS.flatMap(({ table, columns }) =>
      columns.map((column) => `${table}.${column}`),
    ).sort();
    expect(rows.map((row) => row.name)).toEqual(listed);
  });
});

describe('rotation', () => {
  it('should move every column to the active version, once', async () => {
    const ids = await seedEncryptedRows(database.prisma, oldCrypto);

    const result = await rotateContactKeys(database.prisma, newCrypto);

    expect(result).toEqual({ rotated: 4, unreadable: [], remaining: 0 });
    const contact = await contactOf(ids.sightingId);
    expect(contact.keyVersion).toBe(2);
    const read = (data: Uint8Array | null, column: string) =>
      newCrypto.decrypt(data!, 2, contactAad('sighting_contacts', ids.sightingId, column));
    expect(read(contact.phoneCiphertext, 'phone_ciphertext')).toBe(PHONE);
    expect(read(contact.emailCiphertext, 'email_ciphertext')).toBe(EMAIL);
    expect(await rotateContactKeys(database.prisma, newCrypto)).toMatchObject({ rotated: 0 });
    expect(await verifyContactKeys(database.prisma, newCrypto)).toEqual({
      checked: 4,
      unreadable: [],
    });
  });

  it('should keep a column that is empty empty', async () => {
    const { sightingId } = await seedEncryptedRows(database.prisma, oldCrypto);
    await database.prisma.sightingContact.update({
      where: { sightingId },
      data: { phoneCiphertext: null },
    });

    await rotateContactKeys(database.prisma, newCrypto);

    const contact = await contactOf(sightingId);
    expect(contact.phoneCiphertext).toBeNull();
    expect(contact.keyVersion).toBe(2);
  });

  it('should report a value moved to another row and go on with the rest', async () => {
    const first = await seedEncryptedRows(database.prisma, oldCrypto);
    const second = await seedEncryptedRows(database.prisma, oldCrypto);
    const stolen = await contactOf(first.sightingId);
    await database.prisma.sightingContact.update({
      where: { sightingId: second.sightingId },
      data: { phoneCiphertext: stolen.phoneCiphertext },
    });

    const result = await rotateContactKeys(database.prisma, newCrypto);

    expect(result.unreadable).toEqual([{ table: 'sighting_contacts', id: second.sightingId }]);
    expect(result).toMatchObject({ rotated: 7, remaining: 1 });
  });

  it('should work through more rows than one batch', async () => {
    const entries = Array.from({ length: 230 }, () => {
      const id = randomUUID();
      const aad = contactAad('signup_waitlist_entries', id, 'email_ciphertext');
      return {
        id,
        emailCiphertext: oldCrypto.encrypt(EMAIL, aad).data,
        emailDigest: id,
        keyVersion: 1,
      };
    });
    await database.prisma.signupWaitlistEntry.createMany({ data: entries });

    expect(await rotateContactKeys(database.prisma, newCrypto)).toEqual({
      rotated: 230,
      unreadable: [],
      remaining: 0,
    });
    expect((await verifyContactKeys(database.prisma, newCrypto)).checked).toBe(230);
  });
});

describe('recovery', () => {
  it('should read a backup taken before a rotation with the key file in custody', async () => {
    const { sightingId } = await seedEncryptedRows(database.prisma, oldCrypto);
    const backup = await contactOf(sightingId);
    await rotateContactKeys(database.prisma, newCrypto);
    const custody = join(directory, 'custody.json');
    writeContactKeysFile(custody, after);

    // The restore brings the old row back.
    await database.prisma.sightingContact.update({ where: { sightingId }, data: backup });
    const restored = new AesContactCrypto(readContactKeysFile(custody));

    expect((await verifyContactKeys(database.prisma, restored)).unreadable).toEqual([]);
    const aad = contactAad('sighting_contacts', sightingId, 'phone_ciphertext');
    expect(restored.decrypt(backup.phoneCiphertext!, backup.keyVersion, aad)).toBe(PHONE);
  });

  it('should list what a retired or a foreign key can no longer read', async () => {
    const { sightingId } = await seedEncryptedRows(database.prisma, oldCrypto);
    const retired = new AesContactCrypto(removeContactKey(after, 1));
    const foreign = new AesContactCrypto(generateContactKeys());

    for (const crypto of [retired, foreign]) {
      const { checked, unreadable } = await verifyContactKeys(database.prisma, crypto);

      expect(unreadable).toHaveLength(checked);
      expect(unreadable).toContainEqual({ table: 'sighting_contacts', id: sightingId });
    }
  });
});
