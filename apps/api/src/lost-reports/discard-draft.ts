import { removePhotos } from '../common/photos/photo-rows.js';
import type { Tx } from '../common/ports/tx.js';
import type { LostReport } from '../generated/prisma/client.js';
import { lockAnimalRow } from './report-rules.js';

/**
 * A draft leaves nothing behind: its matches go with it, and so does the profile
 * typed in for it, unless something else points to that profile by now. Returns the
 * storage keys of the removed photos.
 */
export async function discardDraft(tx: Tx, report: LostReport): Promise<string[]> {
  const removed = await removePhotos(tx, { lostReportId: report.id });
  await tx.lostReport.delete({ where: { id: report.id } });
  if (!report.animalBornWithReport) return removed;

  const { animalId } = report;
  await lockAnimalRow(tx, animalId);
  // One at a time: a transaction is a single connection.
  const unused =
    (await tx.lostReport.count({ where: { animalId } })) === 0 &&
    (await tx.sighting.count({ where: { animalId } })) === 0 &&
    (await tx.transfer.count({ where: { animalId } })) === 0 &&
    (await tx.adoptionInterest.count({ where: { animalId } })) === 0;
  if (unused) {
    removed.push(...(await removePhotos(tx, { animalId })));
    await tx.animal.delete({ where: { id: animalId } });
  }
  return removed;
}
