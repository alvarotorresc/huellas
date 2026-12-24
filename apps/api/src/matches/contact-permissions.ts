// Whether the owner of a report may read the contact of whoever saw the animal, or
// has to ask first. The first contact of an account in thirty days is shown at once;
// after that, whoever left it says whether it may be given.
import { compareChips, limits } from '@huellas/shared';
import { Inject, Injectable } from '@nestjs/common';
import { AppError } from '../common/app-error.js';
import { madridDay } from '../common/days.js';
import { CONTACT_CRYPTO } from '../common/ports/contact-crypto.port.js';
import type { ContactCrypto } from '../common/ports/contact-crypto.port.js';
import { NOTIFICATION_PORT } from '../common/ports/notification.port.js';
import type { NotificationPort } from '../common/ports/notification.port.js';
import type { Tx } from '../common/ports/tx.js';
import { reportSubject, sightingSubject } from '../matching/subjects.js';
import { QUOTAS } from '../rate-limit/index.js';
import { ContactLinks } from './contact-links.js';
import { flagAccount } from './flag-account.js';
import type { MatchInContext } from './match-access.js';

const DAY_MS = 24 * 60 * 60 * 1000;

/** How far back a contact still counts against the one shown without asking. */
const FREE_CONTACT_WINDOW_MS = 30 * DAY_MS;
/** How many contacts that nobody could be asked about an account reads in that time. */
const UNASKABLE_CONTACTS = 2;
/** How long whoever is asked has to answer. */
export const ANSWER_WINDOW_MS = 7 * DAY_MS;

/**
 * `FREE` to read it now, `ASK` whoever left it, `REVIEW` by the administration when
 * there is no way of asking, or `DECLINED` because they said no.
 */
export type Standing = 'FREE' | 'ASK' | 'REVIEW' | 'DECLINED';

/** The account asking, with what a new account at the same address would share. */
export interface Viewer {
  userId: string;
  digest: string;
}

/** The day a disclosure counts against, as the database stores a date. */
export const quotaDay = (now: Date) => new Date(`${madridDay(now)}T00:00:00Z`);

/** Everything an account has read or asked for, also before it was last deleted. */
export const ofViewer = ({ userId, digest }: Viewer) => ({
  reveals: { OR: [{ revealedByUserId: userId }, { viewerDigest: digest }] },
  requests: { OR: [{ requestedByUserId: userId }, { requesterDigest: digest }] },
});

@Injectable()
export class ContactPermissions {
  constructor(
    private readonly links: ContactLinks,
    @Inject(CONTACT_CRYPTO) private readonly crypto: ContactCrypto,
    @Inject(NOTIFICATION_PORT) private readonly notifications: NotificationPort,
  ) {}

  /** Holds the address until the transaction ends, so that only one contact is first. */
  async hold(tx: Tx, userId: string): Promise<Viewer> {
    const { email } = await tx.user.findUniqueOrThrow({
      where: { id: userId },
      select: { email: true },
    });
    const digest = this.crypto.digest(email ?? userId);
    await tx.$executeRaw`
      SELECT pg_advisory_xact_lock(hashtextextended(${`reveal:${digest}`}, 0))`;
    return { userId, digest };
  }

  async standing(tx: Tx, match: MatchInContext, viewer: Viewer): Promise<Standing> {
    const { sighting, lostReport, contactRequest } = match;
    // What a shelter publishes is nobody's secret.
    if (sighting.shelterId) return 'FREE';
    // What was answered to this account counts from whatever report it asks.
    const answered = await this.asked(tx, sighting.id, viewer);
    const said = (status: string) =>
      contactRequest?.status === status || answered?.status === status;
    if (said('DECLINED')) return 'DECLINED';
    if (!(await tx.sightingContact.count({ where: { sightingId: sighting.id } }))) return 'FREE';
    const read = await tx.contactReveal.count({
      where: { matchId: match.id, countsTowardQuota: true },
    });
    if (read > 0 || said('GRANTED')) return 'FREE';

    // Whoever knows the whole chip number has the animal's papers.
    const lost = reportSubject(lostReport);
    const seen = sightingSubject(sighting);
    if (lost && seen && compareChips(lost, seen) === 'SAME') return 'FREE';

    const recent = await tx.contactReveal.findMany({
      where: {
        ...ofViewer(viewer).reveals,
        viewer: 'OWNER',
        countsTowardQuota: true,
        revealedAt: { gt: new Date(Date.now() - FREE_CONTACT_WINDOW_MS) },
      },
      select: { phoneOnly: true },
    });
    if (await this.addressee(tx, match)) return recent.length === 0 ? 'FREE' : 'ASK';
    const unaskable = recent.filter((reveal) => reveal.phoneOnly).length;
    return unaskable < UNASKABLE_CONTACTS ? 'FREE' : 'REVIEW';
  }

  /**
   * Whether whoever saw the animal would find out that a report took their
   * sighting, and could take it back. Without that, taking it changes nothing.
   */
  async canBeTold(tx: Tx, match: MatchInContext): Promise<boolean> {
    return match.sighting.shelterId !== null || (await this.addressee(tx, match)) !== null;
  }

  /**
   * Who can be asked by email about a sighting: the address left with it, or the one
   * of the account that published it. `null` when there is neither.
   */
  async addressee(
    tx: Tx,
    { sighting }: MatchInContext,
  ): Promise<{ sightingId: string } | { userId: string } | null> {
    const left = await tx.sightingContact.count({
      where: { sightingId: sighting.id, emailCiphertext: { not: null } },
    });
    if (left > 0) return { sightingId: sighting.id };
    if (!sighting.authorUserId) return null;
    const author = await tx.user.findUnique({
      where: { id: sighting.authorUserId },
      select: { email: true },
    });
    return author?.email ? { userId: sighting.authorUserId } : null;
  }

  /** The last answer, or silence, this account got about this sighting. */
  private asked(tx: Tx, sightingId: string, viewer: Viewer) {
    return tx.contactRequest.findFirst({
      where: { ...ofViewer(viewer).requests, match: { sightingId } },
      // A no outweighs whatever came after it.
      orderBy: [{ answeredAt: { sort: 'desc', nulls: 'last' } }, { createdAt: 'desc' }],
    });
  }

  /**
   * Puts the question, once per account and sighting: a silence or a no is not
   * asked again, nor from another report. Nothing changes for the sighting
   * meanwhile.
   */
  async ask(tx: Tx, match: MatchInContext, viewer: Viewer, standing: Exclude<Standing, 'FREE'>) {
    if (match.contactRequest) return;
    const before = await this.asked(tx, match.sightingId, viewer);
    if (before) {
      // The new report shows where that question stands, and nobody is written to.
      const { status, createdAt, expiresAt, answeredAt } = before;
      await tx.contactRequest.create({
        data: {
          matchId: match.id,
          requestedByUserId: viewer.userId,
          requesterDigest: viewer.digest,
          status,
          createdAt,
          expiresAt,
          answeredAt,
        },
      });
      return;
    }
    await this.assertRoomToday(tx, viewer, match.id);
    if (standing === 'REVIEW') await this.assertRoomForReview(tx, viewer);

    const { id } = await tx.contactRequest.create({
      data: {
        matchId: match.id,
        requestedByUserId: viewer.userId,
        requesterDigest: viewer.digest,
        status: standing === 'ASK' ? 'PENDING' : 'REVIEW',
        expiresAt: new Date(Date.now() + ANSWER_WINDOW_MS),
      },
    });
    if (standing === 'REVIEW') {
      await flagAccount(tx, this.notifications, viewer.userId, 'CONTACT_LIMIT_EXCEEDED');
      return;
    }
    await this.notifications.notify(tx, {
      key: 'CONTACT_PERMISSION_REQUESTED',
      recipient: (await this.addressee(tx, match))!,
      entity: { type: 'SIGHTING', id: match.sightingId },
      occurrence: id,
      params: { lostReportId: match.lostReportId, token: this.links.token(match.id) },
    });
  }

  /** One account cannot fill the queue of the administrator. */
  private async assertRoomForReview(tx: Tx, viewer: Viewer): Promise<void> {
    const waiting = await tx.contactRequest.count({
      where: {
        ...ofViewer(viewer).requests,
        status: 'REVIEW',
        match: {
          lostReport: { status: 'OPEN' },
          sighting: { status: { in: ['ACTIVE', 'CONFIRMED'] } },
        },
      },
    });
    if (waiting >= QUOTAS.reviewsWaitingPerAccount) {
      throw new AppError('ACCEPT_LIMIT_REACHED', 429);
    }
  }

  /**
   * The sightings whose contact was read or asked for in a day, those taken from
   * everybody else with or without one, and those claimed from a shelter, are
   * limited together.
   */
  async assertRoomToday(tx: Tx, viewer: Viewer, matchId: string): Promise<void> {
    const now = new Date();
    const reveals = await tx.contactReveal.findMany({
      where: { ...ofViewer(viewer).reveals, countsTowardQuota: true, quotaDay: quotaDay(now) },
      select: { matchId: true },
    });
    const asked = await tx.contactRequest.findMany({
      where: {
        ...ofViewer(viewer).requests,
        createdAt: { gt: new Date(now.getTime() - 2 * DAY_MS) },
      },
      select: { matchId: true, createdAt: true },
    });
    const accepted = await tx.matchDecision.findMany({
      where: {
        actorUserId: viewer.userId,
        toStatus: 'ACCEPTED',
        // Claims of what a shelter holds count, though they take nothing yet.
        match: { OR: [{ holdsSighting: true }, { sighting: { shelterId: { not: null } } }] },
        decidedAt: { gt: new Date(now.getTime() - 2 * DAY_MS) },
      },
      select: { matchId: true, decidedAt: true },
    });
    const today = [
      ...asked.map(({ matchId: id, createdAt }) => ({ matchId: id, at: createdAt })),
      ...accepted.map(({ matchId: id, decidedAt }) => ({ matchId: id, at: decidedAt })),
    ].filter(({ at }) => madridDay(at) === madridDay(now));
    const matches = new Set([...reveals, ...today].map((row) => row.matchId));
    if (!matches.has(matchId) && matches.size >= limits.acceptedMatchesPerDay) {
      throw new AppError('ACCEPT_LIMIT_REACHED', 429);
    }
  }
}
