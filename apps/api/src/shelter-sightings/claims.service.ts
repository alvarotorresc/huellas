// What a shelter answers to "it is mine". A yes confirms the sighting for that
// owner and closes the profile the shelter had made; a no, also one that comes
// after a yes, leaves everything as it was before.
import { Inject, Injectable } from '@nestjs/common';
import { AppError } from '../common/app-error.js';
import { holdActiveAccount } from '../common/held-account.js';
import { MATCH_PORT } from '../common/ports/match.port.js';
import type { MatchPort } from '../common/ports/match.port.js';
import { NOTIFICATION_PORT } from '../common/ports/notification.port.js';
import type { NotificationPort } from '../common/ports/notification.port.js';
import { SHELTER_CUSTODY } from '../common/ports/shelter-custody.port.js';
import type { ShelterCustody } from '../common/ports/shelter-custody.port.js';
import type { Tx } from '../common/ports/tx.js';
import { PrismaService } from '../database/prisma.service.js';
import { LIMITS, RateLimitService } from '../rate-limit/index.js';
import { ShelterAccess } from '../shelters/shelter-access.js';

export type ClaimAnswer = 'ACCEPTED' | 'REJECTED';

export interface Answering {
  userId: string;
  shelterId: string;
  sightingId: string;
  matchId: string;
}

const WITH_CONTEXT = { lostReport: true, sighting: true, shelterClaim: true } as const;
const TIMEOUT_MS = 15_000;

@Injectable()
export class ShelterClaimAnswers {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: ShelterAccess,
    private readonly limits: RateLimitService,
    @Inject(MATCH_PORT) private readonly matches: MatchPort,
    @Inject(SHELTER_CUSTODY) private readonly custody: ShelterCustody,
    @Inject(NOTIFICATION_PORT) private readonly notifications: NotificationPort,
  ) {}

  /** Answering the same way twice changes nothing. */
  async answer(answering: Answering, answer: ClaimAnswer): Promise<void> {
    await this.prisma.$transaction(
      async (tx) => {
        const match = await this.lock(tx, answering);
        const claim = match.shelterClaim;
        if (!claim) throw new AppError('CLAIM_WITHDRAWN', 409);
        if (claim.status === answer) return;
        const allowed = await this.limits.consume([
          { rule: LIMITS.claimAnswerPerMatch, subject: match.id },
        ]);
        if (!allowed.ok) throw new AppError('TOO_MANY_REQUESTS', 429);

        const wasAccepted = claim.status === 'ACCEPTED';
        if (answer === 'ACCEPTED') await this.accept(tx, match);
        else if (wasAccepted) await this.takeBack(tx, match);
        const resolved = {
          status: answer,
          resolvedAt: new Date(),
          resolvedByUserId: answering.userId,
        };
        // Taking a yes back removes the claim that held what to restore.
        await tx.shelterClaim.upsert({
          where: { matchId: match.id },
          update: resolved,
          create: { ...resolved, matchId: match.id },
        });
        await this.tell(tx, match, wasAccepted ? 'withdrawn' : answer);
      },
      { timeout: TIMEOUT_MS },
    );
  }

  /**
   * The accounts, the shelter, the report and the sighting, in the order every
   * decision and every account deletion take them.
   */
  private async lock(tx: Tx, { userId, shelterId, sightingId, matchId }: Answering) {
    await holdActiveAccount(tx, userId);
    await tx.$queryRaw`
      SELECT 1 FROM users WHERE id = (
        SELECT r.owner_user_id FROM matches m JOIN lost_reports r ON r.id = m.lost_report_id
        WHERE m.id = ${matchId}::uuid
      ) FOR SHARE`;
    await this.access.lockOperating(tx, userId, shelterId);
    await tx.$queryRaw`
      SELECT 1 FROM lost_reports
      WHERE id = (SELECT lost_report_id FROM matches WHERE id = ${matchId}::uuid) FOR SHARE`;
    await tx.$queryRaw`SELECT 1 FROM sightings WHERE id = ${sightingId}::uuid FOR UPDATE`;
    const match = await tx.match.findFirst({
      where: { id: matchId, sightingId, sighting: { shelterId } },
      include: WITH_CONTEXT,
    });
    if (!match) throw new AppError('NOT_FOUND', 404);
    return match;
  }

  private async accept(tx: Tx, match: Claimed): Promise<void> {
    const { id, sightingId, lostReport, sighting } = match;
    if (match.status !== 'ACCEPTED') throw new AppError('CLAIM_WITHDRAWN', 409);
    if (lostReport.status !== 'OPEN') throw new AppError('REPORT_NOT_OPEN', 409);
    if (sighting.status !== 'ACTIVE') throw new AppError('SIGHTING_NOT_AVAILABLE', 409);

    await tx.match.update({ where: { id }, data: { holdsSighting: true } });
    await this.matches.block(tx, sightingId, id);
    await this.custody.ownerConfirmed(tx, id, lostReport.animalId);
  }

  private async takeBack(tx: Tx, match: Claimed): Promise<void> {
    const { id, sightingId, lostReport } = match;
    if (!match.holdsSighting) return;
    await tx.match.update({ where: { id }, data: { holdsSighting: false } });
    // Also brings back what a report closed as found had put away.
    await this.matches.release(tx, sightingId, lostReport.animalId, { byShelter: true });
  }

  private async tell(tx: Tx, match: Claimed, answer: ClaimAnswer | 'withdrawn'): Promise<void> {
    const { id, sightingId, lostReportId, lostReport, sighting } = match;
    if (!lostReport.ownerUserId || lostReport.anonymizedAt) return;
    const variant =
      answer === 'ACCEPTED' ? 'accepted' : answer === 'REJECTED' ? 'rejected' : 'withdrawn';
    await this.notifications.notify(tx, {
      key: 'SHELTER_CLAIM_ANSWERED',
      recipient: { userId: lostReport.ownerUserId },
      entity: { type: 'SIGHTING', id: sightingId },
      occurrence: `${id}:${Date.now()}`,
      params: { lostReportId, shelterId: sighting.shelterId!, variant },
    });
  }
}

type Claimed = Awaited<ReturnType<ShelterClaimAnswers['lock']>>;
