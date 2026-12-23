import { Inject, Injectable } from '@nestjs/common';
import { THRESHOLDS } from '@huellas/shared';
import type {
  MatchDecisionInput,
  MatchDecisionResult,
  PublicSighting,
  RevealedContactDto,
} from '@huellas/shared';
import { AppError } from '../common/app-error.js';
import { GEO_QUERIES } from '../common/ports/geo-queries.port.js';
import type { GeoQueries } from '../common/ports/geo-queries.port.js';
import { MATCHING_PORT } from '../common/ports/matching.port.js';
import type { MatchingPort } from '../common/ports/matching.port.js';
import { NOTIFICATION_PORT } from '../common/ports/notification.port.js';
import type { NotificationPort } from '../common/ports/notification.port.js';
import { PHOTO_STORAGE } from '../common/ports/photo-storage.port.js';
import type { PhotoStorage } from '../common/ports/photo-storage.port.js';
import type { Tx } from '../common/ports/tx.js';
import { PUBLIC_SIGHTING, toPublicSighting } from '../common/views/public-sighting.js';
import { PrismaService } from '../database/prisma.service.js';
import { alertOwner, silenceAlert } from '../matching/match-alerts.js';
import { isVisibleSighting, lockOwnMatch } from './match-access.js';
import type { MatchInContext } from './match-access.js';
import { logDecision, MatchRecords } from './match-records.service.js';
import { OwnerMatches } from './owner-matches.service.js';
import { offeredFields } from './offered-fields.js';
import { RevealService } from './reveal.service.js';

type Decision = MatchDecisionInput['status'];

/** Going back and forth writes to whoever reported each time, so it has a bound. */
const ACCEPTS_PER_MATCH_PER_DAY = 3;
const DAY_MS = 24 * 60 * 60 * 1000;
/** A decision that is undone also scores the sighting again. */
const TIMEOUT_MS = 15_000;

/** Why a match cannot take that decision now. The database refuses the same. */
function assertDecidable({ status, lostReport, sighting }: MatchInContext, decision: Decision) {
  if (status === 'BLOCKED') throw new AppError('MATCH_BLOCKED', 409);
  if (status === 'CLOSED') throw new AppError('MATCH_CLOSED', 409);
  if (lostReport.status === 'WITHDRAWN') throw new AppError('CONTENT_WITHDRAWN', 409);
  if (lostReport.status === 'CLOSED') throw new AppError('REPORT_NOT_OPEN', 409);
  if (decision !== 'ACCEPTED') return;

  if (lostReport.status !== 'OPEN') throw new AppError('REPORT_NOT_OPEN', 409);
  if (sighting.status !== 'ACTIVE' && sighting.status !== 'CONFIRMED') {
    throw new AppError('SIGHTING_NOT_AVAILABLE', 409);
  }
}

/**
 * "It is mine", "it is not" and "I am not sure", always reversible. Accepting
 * takes the sighting away from every other report and shows its contact.
 */
@Injectable()
export class DecisionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly records: MatchRecords,
    private readonly reveals: RevealService,
    private readonly matches: OwnerMatches,
    @Inject(MATCHING_PORT) private readonly matching: MatchingPort,
    @Inject(NOTIFICATION_PORT) private readonly notifications: NotificationPort,
    @Inject(GEO_QUERIES) private readonly geo: GeoQueries,
    @Inject(PHOTO_STORAGE) private readonly storage: PhotoStorage,
  ) {}

  decide(userId: string, matchId: string, decision: Decision): Promise<MatchDecisionResult> {
    return this.reveals.flaggingExcess(userId, () =>
      this.prisma.$transaction(
        async (tx) => {
          const match = await lockOwnMatch(tx, userId, matchId);
          assertDecidable(match, decision);
          // Repeating a decision changes nothing and writes to nobody.
          if (decision !== match.status) {
            if (decision === 'ACCEPTED') await this.accept(tx, userId, match);
            else if (match.status === 'ACCEPTED') await this.revert(tx, userId, match, decision);
            else await this.change(tx, userId, match, decision);
          }

          const afterAccepting =
            decision === 'ACCEPTED' ? await this.afterAccepting(tx, userId, match) : {};
          return { match: await this.matches.one(userId, matchId, tx), ...afterAccepting };
        },
        { timeout: TIMEOUT_MS },
      ),
    );
  }

  /** Reads the contact again. Each reading is recorded; only the first one counts. */
  contact(userId: string, matchId: string): Promise<RevealedContactDto> {
    return this.reveals.flaggingExcess(userId, () =>
      this.prisma.$transaction((tx) => this.reveals.reveal(tx, matchId, userId)),
    );
  }

  /** The match first, then everything else: the order the database expects. */
  private async accept(tx: Tx, userId: string, match: MatchInContext): Promise<void> {
    const { id, sightingId, lostReportId, lostReport, sighting } = match;
    const earlier = await tx.matchDecision.count({
      where: {
        matchId: id,
        toStatus: 'ACCEPTED',
        decidedAt: { gt: new Date(Date.now() - DAY_MS) },
      },
    });
    if (earlier >= ACCEPTS_PER_MATCH_PER_DAY) throw new AppError('TOO_MANY_REQUESTS', 429);

    await tx.match.update({ where: { id }, data: { status: 'ACCEPTED' } });
    const decision = await logDecision(tx, match, 'ACCEPTED', userId);
    await this.records.block(tx, sightingId, id);
    await tx.sighting.update({
      where: { id: sightingId },
      // From now on the sighting is known to be of this animal.
      data: { status: 'CONFIRMED', animalId: sighting.animalId ?? lostReport.animalId },
    });
    await silenceAlert(tx, this.notifications, { ownerUserId: userId, lostReportId, sightingId });

    // A shelter is told at its addresses; a person, at the contact they left.
    await this.notifications.notify(tx, {
      key: sighting.shelterId ? 'SHELTER_SIGHTING_CONFIRMED' : 'SIGHTING_CONFIRMED',
      recipient: sighting.shelterId ? { shelterId: sighting.shelterId } : { sightingId },
      entity: { type: 'SIGHTING', id: sightingId },
      occurrence: decision.id,
      params: { lostReportId },
    });
  }

  private async revert(
    tx: Tx,
    userId: string,
    match: MatchInContext,
    decision: Exclude<Decision, 'ACCEPTED'>,
  ): Promise<void> {
    const { id, sightingId, lostReportId, lostReport, sighting } = match;
    await tx.match.update({ where: { id }, data: { status: decision } });
    const logged = await logDecision(tx, match, decision, userId);
    const linked = await this.records.unblock(tx, sightingId);

    if (sighting.status === 'CONFIRMED') {
      await tx.sighting.update({
        where: { id: sightingId },
        data: {
          status: 'ACTIVE',
          ...(sighting.animalId === lostReport.animalId && { animalId: null }),
        },
      });
    }
    if (!sighting.shelterId) {
      await this.notifications.notify(tx, {
        key: 'SIGHTING_CONFIRMATION_REVERTED',
        recipient: { sightingId },
        entity: { type: 'SIGHTING', id: sightingId },
        occurrence: logged.id,
      });
    }
    // Whoever was waiting behind gets the sighting back, and hears about it if
    // they never did.
    for (const other of linked) {
      const { ownerUserId, status } = other.lostReport;
      if (!ownerUserId || status !== 'OPEN') continue;
      await alertOwner(tx, this.notifications, 'SIGHTING_LINKED', {
        ownerUserId,
        lostReportId: other.lostReportId,
        sightingId,
      });
    }
    await this.matching.onSighting(tx, sightingId);
    await silenceAlert(tx, this.notifications, { ownerUserId: userId, lostReportId, sightingId });
  }

  private async change(tx: Tx, userId: string, match: MatchInContext, decision: Decision) {
    const { id, sightingId, lostReportId } = match;
    await tx.match.update({ where: { id }, data: { status: decision } });
    await logDecision(tx, match, decision, userId);
    // They have seen it: nothing left to announce.
    await silenceAlert(tx, this.notifications, { ownerUserId: userId, lostReportId, sightingId });
  }

  /** The contact, and what else is worth doing now that the animal has been found. */
  private async afterAccepting(tx: Tx, userId: string, match: MatchInContext) {
    const contact = await this.reveals.reveal(tx, match.id, userId);
    const empty = contact.kind === 'PERSON' && !contact.phone && !contact.email;
    const suggestedFields = offeredFields(match.lostReport, match.sighting);

    return {
      // A sighting without contact has nothing to show.
      ...(!empty && { contact }),
      similar: await this.similarTo(tx, userId, match.sightingId),
      ...(suggestedFields.length > 0 && { suggestedFields }),
      suggestClose: match.sighting.inCustody,
    };
  }

  /** Other sightings that may show the same animal, for the owner to look at. */
  private async similarTo(tx: Tx, userId: string, sightingId: string): Promise<PublicSighting[]> {
    const near = await this.geo.similarSightings(tx, sightingId);
    const ids = near.map((found) => found.id);
    const found = await tx.sighting.findMany({
      where: { id: { in: ids }, OR: [{ authorUserId: null }, { authorUserId: { not: userId } }] },
      include: PUBLIC_SIGHTING,
    });
    return found
      .filter(isVisibleSighting)
      .sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id))
      .slice(0, THRESHOLDS.similar)
      .map((sighting) => toPublicSighting(sighting, this.storage));
  }
}
