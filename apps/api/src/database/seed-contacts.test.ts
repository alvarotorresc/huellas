import { describe, expect, it, vi } from 'vitest';
import { AesContactCrypto } from '../crypto/aes-contact-crypto.js';
import { generateContactKeys } from '../crypto/contact-keys.js';
import { openContact } from '../sightings/sighting-contact.js';
import { SEED_CONTACTS, sealSeedContacts } from './seed-contacts.js';

describe('the contacts of the development data', () => {
  it('should be written so that the API can read them back', async () => {
    const crypto = new AesContactCrypto(generateContactKeys());
    const update = vi.fn();
    const prisma = { sightingContact: { update } } as unknown as Parameters<
      typeof sealSeedContacts
    >[0];

    await sealSeedContacts(prisma, crypto);

    const written = update.mock.calls.map(([call]) => {
      const { where, data } = call as { where: { sightingId: string }; data: object };
      const row = { sightingId: where.sightingId, ...data };
      return {
        sightingId: where.sightingId,
        ...openContact(crypto, row as Parameters<typeof openContact>[1]),
      };
    });
    expect(written).toEqual(SEED_CONTACTS);
  });
});
