import { Inject, Injectable } from '@nestjs/common';
import { hardFilters, THRESHOLDS } from '@huellas/shared';
import type { OwnerMatch } from '@huellas/shared';
import { AppError } from '../common/app-error.js';
import { PHOTO_STORAGE } from '../common/ports/photo-storage.port.js';
import type { PhotoStorage } from '../common/ports/photo-storage.port.js';
import type { Tx } from '../common/ports/tx.js';
import { PrismaService } from '../database/prisma.service.js';
import type { LostReport } from '../generated/prisma/client.js';
import { reportSubject, sightingSubject } from '../matching/subjects.js';
import { findOwnMatch, isVisibleSighting, MATCH_WITH_CONTEXT } from './match-access.js';
import type { MatchInContext } from './match-access.js';
import { byRelevance, toOwnerMatch } from './owner-match.dto.js';

/** A suggestion nobody has looked at leaves the list with a sighting that is over. */
function isListed({ status, sighting }: MatchInContext): boolean {
  const over = sighting.status !== 'ACTIVE' && sighting.status !== 'CONFIRMED';
  return isVisibleSighting(sighting) && !(over && status === 'PENDING');
}

/**
 * A suggestion kept from before the moment of the loss was corrected: what was
 * seen earlier than that, past the hours of doubt the rules allow, is not it.
 */
function isBeforeTheLoss(report: LostReport, { origin, sighting }: MatchInContext): boolean {
  const lost = reportSubject(report);
  const seen = sightingSubject(sighting);
  if (origin !== 'SUGGESTED' || !lost || !seen) return false;
  return hardFilters(lost, seen).includes('BEFORE_LOSS');
}

/** The matches of a report, as its owner reads them. */
@Injectable()
export class OwnerMatches {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(PHOTO_STORAGE) private readonly storage: PhotoStorage,
  ) {}

  async one(userId: string, matchId: string, tx: Tx = this.prisma): Promise<OwnerMatch> {
    return toOwnerMatch(await findOwnMatch(tx, userId, matchId), this.storage);
  }

  async ofReport(userId: string, lostReportId: string): Promise<OwnerMatch[]> {
    const report = await this.prisma.lostReport.findFirst({
      where: { id: lostReportId, ownerUserId: userId },
    });
    if (!report) throw new AppError('NOT_FOUND', 404);

    const matches = await this.prisma.match.findMany({
      where: { lostReportId },
      include: MATCH_WITH_CONTEXT,
    });
    const listed = matches.filter(isListed).sort(byRelevance);
    // A draft shows a short list to decide on before publishing.
    const shown =
      report.status === 'DRAFT'
        ? listed.filter((match) => !isBeforeTheLoss(report, match)).slice(0, THRESHOLDS.draftList)
        : listed;
    return shown.map((match) => toOwnerMatch(match, this.storage));
  }
}
