// The contacts of the development data, encrypted with the development key of this
// machine, which plain SQL cannot do. `pnpm db:seed` runs it after `seed.sql`.
import { fileURLToPath } from 'node:url';
import { PrismaPg } from '@prisma/adapter-pg';
import { AesContactCrypto } from '../crypto/aes-contact-crypto.js';
import { loadContactKeys } from '../crypto/contact-keys.js';
import { PrismaClient } from '../generated/prisma/client.js';
import { sealContact } from '../sightings/sighting-contact.js';

/** The sightings of `seed.sql` whose author left a way to reach them. */
export const SEED_CONTACTS = [
  { sightingId: '5eed0000-0000-4000-8000-000000000043', email: 'javi@example.test' },
  {
    sightingId: '5eed0000-0000-4000-8000-000000000044',
    email: 'lucia@example.test',
    phone: '+34600000000',
  },
];

export async function sealSeedContacts(
  prisma: Pick<PrismaClient, 'sightingContact'>,
  crypto: AesContactCrypto,
): Promise<void> {
  for (const { sightingId, ...contact } of SEED_CONTACTS) {
    await prisma.sightingContact.update({
      where: { sightingId },
      data: sealContact(crypto, sightingId, contact),
    });
  }
}

/* v8 ignore start: the command itself, which the browser journeys run */
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { DATABASE_URL, CONTACT_KEYS_FILE, NODE_ENV } = process.env;
  if (NODE_ENV === 'production') throw new Error('Invented data never goes into production');
  if (!DATABASE_URL) throw new Error('DATABASE_URL is required');
  const keys = loadContactKeys({ nodeEnv: 'development', path: CONTACT_KEYS_FILE });
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: DATABASE_URL }),
  });
  try {
    await sealSeedContacts(prisma, new AesContactCrypto(keys));
  } finally {
    await prisma.$disconnect();
  }
}
/* v8 ignore stop */
