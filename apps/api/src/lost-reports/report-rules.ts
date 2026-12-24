// What a report needs to be published, when it can still be changed and the lock
// of the animal behind it.
import { AppError } from '../common/app-error.js';
import type { Tx } from '../common/ports/tx.js';
import type { LostReport, ReportStatus } from '../generated/prisma/client.js';

/** A clock of a phone can be a little ahead. */
const CLOCK_SKEW_MS = 5 * 60 * 1000;

/** Only a draft or an open report changes: the others are the record of what happened. */
export function assertEditable(status: ReportStatus): void {
  if (status === 'WITHDRAWN') throw new AppError('CONTENT_WITHDRAWN', 409);
  if (status !== 'DRAFT' && status !== 'OPEN') throw new AppError('REPORT_NOT_EDITABLE', 409);
}

/** Species, at least one photo, a colour, the size, the place and the moment. */
export function assertComplete(report: LostReport, photos: number): void {
  const missing = [
    photos === 0 && 'photos',
    report.colors.length === 0 && 'colors',
    report.size === null && 'size',
    report.exactLat === null && 'location',
    report.lostAt === null && 'lostAt',
  ].filter((field) => field !== false);

  if (missing.length > 0) {
    throw new AppError(
      'REPORT_INCOMPLETE',
      409,
      missing.map((field) => ({ field, code: 'required' })),
    );
  }
}

/** A loss cannot be in the future, nor after the report that told about it. */
export function assertPossibleLoss(lostAt: Date, publishedAt: Date | null): void {
  if (lostAt.getTime() > (publishedAt ?? new Date()).getTime() + CLOCK_SKEW_MS) {
    throw new AppError('VALIDATION_ERROR', 400, [{ field: 'lostAt', code: 'future' }]);
  }
}

export async function lockAnimalRow(tx: Tx, animalId: string): Promise<void> {
  await tx.$queryRaw`SELECT 1 FROM animals WHERE id = ${animalId}::uuid FOR UPDATE`;
}
