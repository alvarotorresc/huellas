import { Inject, Injectable } from '@nestjs/common';
import type { OwnerLostReport, SuggestableField } from '@huellas/shared';
import { AppError } from '../common/app-error.js';
import { MATCHING_PORT } from '../common/ports/matching.port.js';
import type { MatchingPort } from '../common/ports/matching.port.js';
import { PHOTO_STORAGE } from '../common/ports/photo-storage.port.js';
import type { PhotoStorage } from '../common/ports/photo-storage.port.js';
import type { Tx } from '../common/ports/tx.js';
import { OWNER_REPORT, toOwnerLostReport } from '../common/views/owner-lost-report.js';
import { PrismaService } from '../database/prisma.service.js';
import type { Animal, LostReport, Sighting } from '../generated/prisma/client.js';
import { MatchingOutOfTime } from '../matching/suggestions.service.js';
import { lockOwnMatch } from './match-access.js';
import { offeredFields } from './offered-fields.js';

/** The values of the sighting for the chosen fields that `target` still lacks. */
function missingIn(target: LostReport | Animal, sighting: Sighting, fields: SuggestableField[]) {
  const missing = fields.filter((field) =>
    field === 'marks' ? target.marks.length === 0 : target[field] === null,
  );
  const values = Object.fromEntries(missing.map((field) => [field, sighting[field]]));
  // A collar colour brings its collar with it.
  return missing.includes('collarColor') && target.collar === null
    ? { ...values, collar: 'YES' as const }
    : values;
}

/**
 * Copies what a sighting knows into the report and the animal, only when the owner
 * asks and only once they have accepted that it is theirs.
 */
@Injectable()
export class ApplyFieldsService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(MATCHING_PORT) private readonly matching: MatchingPort,
    @Inject(PHOTO_STORAGE) private readonly storage: PhotoStorage,
  ) {}

  apply(userId: string, matchId: string, fields: string[]): Promise<OwnerLostReport> {
    return this.prisma.$transaction(
      async (tx) => {
        const match = await lockOwnMatch(tx, userId, matchId);
        // Before accepting, a sighting only shows the end of its chip number.
        // Nor before a shelter agrees: a claim would be a way of reading what it wrote.
        const claim = match.sighting.shelterId !== null && !match.holdsSighting;
        if (match.status !== 'ACCEPTED' || claim) throw new AppError('MATCH_NOT_ACCEPTED', 409);
        if (match.lostReport.status !== 'OPEN') throw new AppError('REPORT_NOT_EDITABLE', 409);

        const offered = offeredFields(match.lostReport, match.sighting);
        const chosen = offered.filter((field) => fields.includes(field));
        if (chosen.length !== new Set(fields).size) {
          throw new AppError('FIELD_NOT_OFFERED', 409);
        }
        await this.copy(tx, match.lostReport, match.sighting, chosen);

        const report = await tx.lostReport.findUniqueOrThrow({
          where: { id: match.lostReportId },
          include: OWNER_REPORT,
        });
        return toOwnerLostReport(report, this.storage);
      },
      { timeout: 15_000 },
    );
  }

  private async copy(tx: Tx, report: LostReport, sighting: Sighting, fields: SuggestableField[]) {
    const animal = await tx.animal.findUniqueOrThrow({ where: { id: report.animalId } });
    await tx.lostReport.update({
      where: { id: report.id },
      data: missingIn(report, sighting, fields),
    });
    await tx.animal.update({ where: { id: animal.id }, data: missingIn(animal, sighting, fields) });
    // The report says more now, so what is still pending may score otherwise.
    try {
      await this.matching.onReport(tx, report.id);
    } catch (error) {
      // The report is marked as pending; what the owner asked for is done.
      if (!(error instanceof MatchingOutOfTime)) throw error;
    }
  }
}
