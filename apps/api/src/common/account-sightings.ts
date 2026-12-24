// Which sightings are surely somebody's, to count them and to erase what they hold.
import type { Prisma } from '../generated/prisma/client.js';
import type { ContactCrypto } from './ports/contact-crypto.port.js';
import type { Tx } from './ports/tx.js';

/**
 * What the account published, and what was published without one leaving its proven
 * address: whoever reads that inbox is who can edit and close it. A phone proves
 * nothing, and neither does an address the account no longer has.
 */
export async function sightingsOfAccount(
  tx: Tx,
  crypto: ContactCrypto,
  userId: string,
): Promise<Prisma.SightingWhereInput> {
  const published = { authorUserId: userId, shelterId: null };
  const user = await tx.user.findUnique({
    where: { id: userId },
    select: { email: true, emailVerifiedAt: true },
  });
  if (!user?.email || !user.emailVerifiedAt) return published;

  const emailDigest = crypto.digest(user.email);
  return {
    OR: [published, { authorUserId: null, shelterId: null, contact: { emailDigest } }],
  };
}
