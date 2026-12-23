import type { Prisma } from '../generated/prisma/client.js';
import { removePhotos } from './photos/photo-rows.js';
import type { Tx } from './ports/tx.js';

/**
 * Reports carry their own copy of an animal, so erasing an account or a profile
 * empties them too: what stays is the species, the description in closed fields,
 * the published zone and the dates. The area label goes, because it may spell out
 * an address. Returns the storage keys of the removed photos.
 */
export async function anonymizeReports(
  tx: Tx,
  where: Prisma.LostReportWhereInput,
): Promise<string[]> {
  const storageKeys = await removePhotos(tx, { lostReport: where });
  await tx.lostReport.updateMany({
    where: { ...where, anonymizedAt: null },
    data: {
      ownerUserId: null,
      name: null,
      chipNumber: null,
      marksNote: null,
      ownerPhoneCiphertext: null,
      ownerPhoneKeyVersion: null,
      exactLat: null,
      exactLng: null,
      locationSource: null,
      areaLabel: null,
      anonymizedAt: new Date(),
    },
  });
  return storageKeys;
}
