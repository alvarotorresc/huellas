// The owner recognises their animal in a sighting the matching never put in front
// of them. They are a person looking at it, so how long after or how far away is
// theirs to judge once they have been told why it does not fit. Another species
// never is.
import { hardFilters, scoreMatch } from '@huellas/shared';
import type { OwnerMatch } from '@huellas/shared';
import { Inject, Injectable } from '@nestjs/common';
import { sightingsOfAccount } from '../common/account-sightings.js';
import { AppError } from '../common/app-error.js';
import { holdActiveAccount } from '../common/held-account.js';
import { CONTACT_CRYPTO } from '../common/ports/contact-crypto.port.js';
import type { ContactCrypto } from '../common/ports/contact-crypto.port.js';
import type { Tx } from '../common/ports/tx.js';
import { PUBLIC_SIGHTING } from '../common/views/public-sighting.js';
import { PrismaService } from '../database/prisma.service.js';
import type { LostReport, Sighting } from '../generated/prisma/client.js';
import { storedScore } from '../matching/match-alerts.js';
import { reportSubject, sightingSubject } from '../matching/subjects.js';
import { LIMITS, RateLimitService } from '../rate-limit/index.js';
import { isVisibleSighting } from './match-access.js';
import { OwnerMatches } from './owner-matches.service.js';

interface Proposal {
  sightingId: string;
  acknowledgeMismatch?: boolean;
}

@Injectable()
export class OwnerProposals {
  constructor(
    private readonly prisma: PrismaService,
    private readonly matches: OwnerMatches,
    private readonly limits: RateLimitService,
    @Inject(CONTACT_CRYPTO) private readonly crypto: ContactCrypto,
  ) {}

  /**
   * Nobody is written to: it is the owner's own act, and nothing is decided yet.
   * Proposing a pair that already exists answers with it.
   */
  propose(userId: string, lostReportId: string, proposal: Proposal): Promise<OwnerMatch> {
    return this.prisma.$transaction(async (tx) => {
      // The order a decision takes its rows in.
      await holdActiveAccount(tx, userId);
      await tx.$queryRaw`
        SELECT id FROM lost_reports WHERE id = ${lostReportId}::uuid FOR SHARE`;
      const report = await tx.lostReport.findFirst({
        where: { id: lostReportId, ownerUserId: userId },
      });
      if (!report) throw new AppError('NOT_FOUND', 404);
      if (report.status !== 'OPEN') throw new AppError('REPORT_NOT_OPEN', 409);

      const sighting = await this.available(tx, userId, report, proposal.sightingId);
      const pair = { sightingId: sighting.id, lostReportId };
      const known = await tx.match.findUnique({ where: { sightingId_lostReportId: pair } });
      if (known) {
        // A suggestion nobody had looked at is from now on something a person says.
        const untouched =
          known.status === 'PENDING' && known.origin === 'SUGGESTED' && !known.endorsedBySighterAt;
        if (untouched) {
          await tx.match.update({ where: { id: known.id }, data: { origin: 'PROPOSED_BY_OWNER' } });
        }
        return this.matches.one(userId, known.id, tx);
      }
      const id = await this.create(tx, report, sighting, proposal.acknowledgeMismatch);
      return this.matches.one(userId, id, tx);
    });
  }

  /** The sighting, locked, if this owner may link it to that report. */
  private async available(
    tx: Tx,
    userId: string,
    report: LostReport,
    sightingId: string,
  ): Promise<Sighting> {
    await tx.$queryRaw`SELECT id FROM sightings WHERE id = ${sightingId}::uuid FOR UPDATE`;
    const sighting = await tx.sighting.findUnique({
      where: { id: sightingId },
      include: PUBLIC_SIGHTING,
    });
    if (!sighting || !isVisibleSighting(sighting)) throw new AppError('NOT_FOUND', 404);
    if (sighting.status !== 'ACTIVE' && sighting.status !== 'CONFIRMED') {
      throw new AppError('SIGHTING_NOT_AVAILABLE', 409);
    }
    const own = await sightingsOfAccount(tx, this.crypto, userId);
    const theirs = await tx.sighting.count({ where: { AND: [{ id: sightingId }, own] } });
    // Also what they published for a shelter, which the database refuses too.
    if (theirs > 0 || sighting.authorUserId === userId) {
      throw new AppError('OWN_SIGHTING', 409);
    }
    if (sighting.species !== report.species) throw new AppError('SPECIES_MISMATCH', 409);
    return sighting;
  }

  private async create(
    tx: Tx,
    report: LostReport,
    sighting: Sighting,
    acknowledged = false,
  ): Promise<string> {
    // An open report and a visible sighting always have a time and a place.
    const lost = reportSubject(report)!;
    const seen = sightingSubject(sighting)!;
    const misfits = hardFilters(lost, seen);
    if (misfits.length > 0 && !acknowledged) {
      throw new AppError(
        'DOES_NOT_FIT',
        409,
        misfits.map((code) => ({ field: 'sightingId', code })),
      );
    }
    // Only a new link counts: a refusal or a repetition costs nothing.
    const allowed = await this.limits.consume([
      { rule: LIMITS.manualLinkPerAccount, subject: report.ownerUserId! },
    ]);
    if (!allowed.ok) throw new AppError('TOO_MANY_REQUESTS', 429);
    // A pair that does not fit has no score: the reason is shown instead.
    const { explanation, ...numbers } = storedScore(scoreMatch(lost, seen));
    const taken = await tx.match.count({
      where: { sightingId: sighting.id, status: 'ACCEPTED', holdsSighting: true },
    });
    const { id } = await tx.match.create({
      data: {
        sightingId: sighting.id,
        lostReportId: report.id,
        origin: 'PROPOSED_BY_OWNER',
        // Another owner says it is theirs: it waits until they take that back.
        ...(taken > 0 && { status: 'BLOCKED', statusBeforeBlock: 'PENDING' }),
        ...numbers,
        explanation: { ...explanation },
      },
      select: { id: true },
    });
    return id;
  }
}
