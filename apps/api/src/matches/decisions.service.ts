import { Inject, Injectable } from '@nestjs/common';
import { THRESHOLDS } from '@huellas/shared';
import type {
  MatchDecisionInput,
  MatchDecisionResult,
  PublicSighting,
  RevealedContactDto,
} from '@huellas/shared';
import { AppError } from '../common/app-error.js';
import { madridDay } from '../common/days.js';
import { GEO_QUERIES } from '../common/ports/geo-queries.port.js';
import type { GeoQueries } from '../common/ports/geo-queries.port.js';
import { NOTIFICATION_PORT } from '../common/ports/notification.port.js';
import type { NotificationPort } from '../common/ports/notification.port.js';
import { PHOTO_STORAGE } from '../common/ports/photo-storage.port.js';
import type { PhotoStorage } from '../common/ports/photo-storage.port.js';
import type { Tx } from '../common/ports/tx.js';
import { PUBLIC_SIGHTING, toPublicSighting } from '../common/views/public-sighting.js';
import { PrismaService } from '../database/prisma.service.js';
import { silenceAlert } from '../matching/match-alerts.js';
import { QUOTAS } from '../rate-limit/index.js';
import { ContactLinks } from './contact-links.js';
import { ContactPermissions } from './contact-permissions.js';
import { isVisibleSighting, lockOwnMatch } from './match-access.js';
import type { MatchInContext } from './match-access.js';
import { logDecision, MatchRecords } from './match-records.service.js';
import { OwnerMatches } from './owner-matches.service.js';
import { offeredFields } from './offered-fields.js';
import { RevealService } from './reveal.service.js';
import { ShelterClaims } from './shelter-claims.js';

type Decision = MatchDecisionInput['status'];

const DAY_MS = 24 * 60 * 60 * 1000;
/** A decision that is undone also scores the sighting again. */
const TIMEOUT_MS = 15_000;

/**
 * Each change is a message of its own, so that what was last read is true. How
 * often an owner can change their mind in a day is what bounds them.
 */
const eachChange = (matchId: string) => `${matchId}:${Date.now()}`;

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
 * takes the sighting away from every other report and shows its contact, unless
 * whoever left it has to be asked first: then nothing changes until they say yes.
 * When its author could never find out, it only shows the contact to this owner
 * and the sighting stays as it was. About an animal a shelter holds, accepting is
 * a claim that the shelter answers: nothing changes until it does.
 */
@Injectable()
export class DecisionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly records: MatchRecords,
    private readonly reveals: RevealService,
    private readonly matches: OwnerMatches,
    private readonly permissions: ContactPermissions,
    private readonly links: ContactLinks,
    private readonly claims: ShelterClaims,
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
          if (decision === 'ACCEPTED' && !(await this.mayRead(tx, userId, match))) {
            return { match: await this.matches.one(userId, matchId, tx) };
          }
          const claimed = match.sighting.shelterId !== null;
          const holds =
            !claimed && decision === 'ACCEPTED' && (await this.permissions.canBeTold(tx, match));
          // Repeating a decision changes nothing and writes to nobody, unless
          // whoever could not be told about it can be now.
          if (decision !== match.status || (holds && !match.holdsSighting)) {
            if (decision === 'ACCEPTED') {
              await this.assertAcceptsToday(tx, userId, match);
              if (holds || claimed) await this.assertRoomToday(tx, userId, matchId);
              if (claimed) await this.claim(tx, userId, match);
              else await this.accept(tx, userId, match, holds);
            } else if (match.status === 'ACCEPTED') {
              await this.revert(tx, userId, match, decision);
            } else await this.change(tx, userId, match, decision);
          }

          const afterAccepting =
            decision === 'ACCEPTED' ? await this.afterAccepting(tx, userId, match) : {};
          return { match: await this.matches.one(userId, matchId, tx), ...afterAccepting };
        },
        { timeout: TIMEOUT_MS },
      ),
    );
  }

  /**
   * Accepts for an owner whose question was answered with a yes, unless they have
   * since changed their mind or the sighting is no longer free.
   */
  async acceptGranted(tx: Tx, userId: string, matchId: string): Promise<void> {
    const match = await lockOwnMatch(tx, userId, matchId);
    const { status, lostReport, sighting } = match;
    const stillWanted = status === 'PENDING' || status === 'UNSURE' || !match.holdsSighting;
    if (stillWanted && lostReport.status === 'OPEN' && sighting.status === 'ACTIVE') {
      // Asked for already, so it has had its place in that day.
      await this.accept(tx, userId, match, true);
    }
  }

  /** Reads the contact again. Each reading is recorded; only the first one counts. */
  contact(userId: string, matchId: string): Promise<RevealedContactDto> {
    return this.reveals.flaggingExcess(userId, () =>
      this.prisma.$transaction((tx) => this.reveals.reveal(tx, matchId, userId)),
    );
  }

  /** Whether the contact can be read now; if not, asks for it. */
  private async mayRead(tx: Tx, userId: string, match: MatchInContext): Promise<boolean> {
    const viewer = await this.permissions.hold(tx, userId);
    const standing = await this.permissions.standing(tx, match, viewer);
    if (standing === 'FREE') return true;
    // After a no nothing is asked, but the match says so.
    await this.permissions.ask(tx, match, viewer, standing);
    const { sightingId, lostReportId } = match;
    await silenceAlert(tx, this.notifications, { ownerUserId: userId, lostReportId, sightingId });
    return false;
  }

  /** A sighting without a contact leaves no record of a reading, and counts too. */
  private async assertRoomToday(tx: Tx, userId: string, matchId: string): Promise<void> {
    const viewer = await this.permissions.hold(tx, userId);
    await this.permissions.assertRoomToday(tx, viewer, matchId);
  }

  /** Says it is theirs and takes nothing: the shelter that has the animal answers. */
  private async claim(tx: Tx, userId: string, match: MatchInContext): Promise<void> {
    const { id, sightingId, lostReportId } = match;
    await tx.match.update({ where: { id }, data: { status: 'ACCEPTED', holdsSighting: false } });
    await logDecision(tx, match, 'ACCEPTED', userId);
    await silenceAlert(tx, this.notifications, { ownerUserId: userId, lostReportId, sightingId });
    await this.claims.open(tx, userId, match);
  }

  /**
   * «It is mine», taken back and said again fits in an honest mistake. Past that,
   * the same sighting waits for the next day, whichever report asks.
   */
  private async assertAcceptsToday(
    tx: Tx,
    userId: string,
    { sightingId }: MatchInContext,
  ): Promise<void> {
    const now = new Date();
    const recent = await tx.matchDecision.findMany({
      where: {
        actorUserId: userId,
        toStatus: 'ACCEPTED',
        match: { sightingId },
        decidedAt: { gt: new Date(now.getTime() - 2 * DAY_MS) },
      },
      select: { decidedAt: true },
    });
    const today = recent.filter(({ decidedAt }) => madridDay(decidedAt) === madridDay(now));
    if (today.length >= QUOTAS.acceptsPerSightingPerDay) {
      throw new AppError('ACCEPT_AGAIN_TOMORROW', 429);
    }
  }

  /** The match first, then everything else: the order the database expects. */
  private async accept(
    tx: Tx,
    userId: string,
    match: MatchInContext,
    holds: boolean,
  ): Promise<void> {
    const { id, sightingId, lostReportId, lostReport, sighting } = match;

    await tx.match.update({ where: { id }, data: { status: 'ACCEPTED', holdsSighting: holds } });
    // A question still waiting for its answer has been overtaken.
    await tx.contactRequest.deleteMany({
      where: { matchId: id, status: { in: ['PENDING', 'REVIEW'] } },
    });
    await logDecision(tx, match, 'ACCEPTED', userId);
    if (!holds) {
      await silenceAlert(tx, this.notifications, { ownerUserId: userId, lostReportId, sightingId });
      return;
    }
    await this.records.block(tx, sightingId, id);
    await tx.sighting.update({
      where: { id: sightingId },
      // From now on the sighting is known to be of this animal.
      data: { status: 'CONFIRMED', animalId: sighting.animalId ?? lostReport.animalId },
    });
    await silenceAlert(tx, this.notifications, { ownerUserId: userId, lostReportId, sightingId });

    // At the contact they left or, without one, at their account.
    await this.notifications.notify(tx, {
      key: 'SIGHTING_CONFIRMED',
      recipient: await this.authorOf(tx, match),
      entity: { type: 'SIGHTING', id: sightingId },
      occurrence: eachChange(id),
      // Whoever saw the animal can take it back from the message.
      params: { lostReportId, token: this.links.token(id) },
    });
  }

  private async revert(
    tx: Tx,
    userId: string,
    match: MatchInContext,
    decision: Exclude<Decision, 'ACCEPTED'>,
  ): Promise<void> {
    const { id, sightingId, lostReportId, lostReport, sighting } = match;
    await tx.match.update({ where: { id }, data: { status: decision, holdsSighting: true } });
    await logDecision(tx, match, decision, userId);
    await this.claims.withdraw(tx, match);
    // One that never held the sighting has nothing to give back nor to take back.
    if (match.holdsSighting) await this.records.release(tx, sightingId, lostReport.animalId);
    if (match.holdsSighting && !sighting.shelterId) {
      await this.notifications.notify(tx, {
        key: 'SIGHTING_CONFIRMATION_REVERTED',
        recipient: await this.authorOf(tx, match),
        entity: { type: 'SIGHTING', id: sightingId },
        occurrence: eachChange(id),
        params: { lostReportId },
      });
    }
    await silenceAlert(tx, this.notifications, { ownerUserId: userId, lostReportId, sightingId });
  }

  private async change(tx: Tx, userId: string, match: MatchInContext, decision: Decision) {
    const { id, sightingId, lostReportId } = match;
    await tx.match.update({ where: { id }, data: { status: decision } });
    await logDecision(tx, match, decision, userId);
    // They have seen it: nothing left to announce.
    await silenceAlert(tx, this.notifications, { ownerUserId: userId, lostReportId, sightingId });
  }

  private async authorOf(tx: Tx, match: MatchInContext) {
    return (await this.permissions.addressee(tx, match)) ?? { sightingId: match.sightingId };
  }

  /** The contact, and what else is worth doing now that the animal has been found. */
  private async afterAccepting(tx: Tx, userId: string, match: MatchInContext) {
    const contact = await this.reveals.reveal(tx, match.id, userId);
    const empty = contact.kind === 'PERSON' && !contact.phone && !contact.email;
    // Until a shelter agrees, the sighting is not known to be of their animal.
    const claimed = match.sighting.shelterId !== null;
    const suggestedFields = claimed ? [] : offeredFields(match.lostReport, match.sighting);

    return {
      // A sighting without contact has nothing to show.
      ...(!empty && { contact }),
      similar: await this.similarTo(tx, userId, match),
      ...(suggestedFields.length > 0 && { suggestedFields }),
      suggestClose: !claimed && match.sighting.inCustody,
    };
  }

  /**
   * Other sightings that may show the same animal, for the owner to look at. What
   * they have already turned down is not put in front of them again.
   */
  private async similarTo(
    tx: Tx,
    userId: string,
    { sightingId, lostReportId }: MatchInContext,
  ): Promise<PublicSighting[]> {
    const near = await this.geo.similarSightings(tx, sightingId);
    const ids = near.map((found) => found.id);
    const found = await tx.sighting.findMany({
      where: {
        id: { in: ids },
        OR: [{ authorUserId: null }, { authorUserId: { not: userId } }],
        matches: { none: { lostReportId, status: 'REJECTED' } },
      },
      include: PUBLIC_SIGHTING,
    });
    return found
      .filter(isVisibleSighting)
      .sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id))
      .slice(0, THRESHOLDS.similar)
      .map((sighting) => toPublicSighting(sighting, this.storage));
  }
}
