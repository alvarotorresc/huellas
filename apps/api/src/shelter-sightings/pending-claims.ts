import { AppError } from '../common/app-error.js';
import type { Tx } from '../common/ports/tx.js';
import type { Prisma } from '../generated/prisma/client.js';

/**
 * An animal somebody is waiting for an answer about does not leave the shelter,
 * to an adopter or out of the panel: it is answered first. The caller holds the
 * sightings.
 */
export async function assertNoPendingClaim(
  tx: Tx,
  sighting: Prisma.SightingWhereInput,
): Promise<void> {
  const waiting = await tx.shelterClaim.count({
    where: {
      status: 'REQUESTED',
      match: { status: 'ACCEPTED', lostReport: { status: 'OPEN' }, sighting },
    },
  });
  if (waiting > 0) throw new AppError('CLAIM_PENDING', 409);
}
