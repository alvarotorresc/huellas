// What whoever saw an animal does from the link of an email, without an account: say
// whether their contact may be given, or take back a confirmation of their sighting.
import { isReportPublic } from '@huellas/shared';
import type { ContactAnswer, ContactUndo, FinderContact } from '@huellas/shared';
import { Inject, Injectable } from '@nestjs/common';
import { AppError } from '../common/app-error.js';
import { CONTACT_CRYPTO } from '../common/ports/contact-crypto.port.js';
import type { ContactCrypto } from '../common/ports/contact-crypto.port.js';
import { MATCH_PORT } from '../common/ports/match.port.js';
import type { MatchPort } from '../common/ports/match.port.js';
import { NOTIFICATION_PORT } from '../common/ports/notification.port.js';
import type { NotificationPort } from '../common/ports/notification.port.js';
import { PHOTO_STORAGE } from '../common/ports/photo-storage.port.js';
import type { PhotoStorage } from '../common/ports/photo-storage.port.js';
import type { Tx } from '../common/ports/tx.js';
import { PUBLIC_REPORT } from '../common/views/public-report.js';
import { PrismaService } from '../database/prisma.service.js';
import { silenceAlert } from '../matching/match-alerts.js';
import { toPublicLostReport } from '../public/public-views.js';
import { ContactLinks } from './contact-links.js';
import { ANSWER_WINDOW_MS, ContactPermissions } from './contact-permissions.js';
import { DecisionsService } from './decisions.service.js';
import { logDecision } from './match-records.service.js';

const WITH_CONTEXT = {
  lostReport: { include: PUBLIC_REPORT },
  sighting: true,
  contactRequest: true,
  _count: { select: { decisions: { where: { toStatus: 'ACCEPTED' } } } },
} as const;

const closed = () => new AppError('CONTACT_REQUEST_CLOSED', 409);
const TIMEOUT_MS = 15_000;

/** How long after its report ended the link of a finder still opens. */
const LINK_DAYS_AFTER_CLOSING = 90;
const DAY_MS = 24 * 60 * 60 * 1000;

@Injectable()
export class FinderContactService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly links: ContactLinks,
    private readonly decisions: DecisionsService,
    private readonly permissions: ContactPermissions,
    @Inject(MATCH_PORT) private readonly matches: MatchPort,
    @Inject(NOTIFICATION_PORT) private readonly notifications: NotificationPort,
    @Inject(CONTACT_CRYPTO) private readonly crypto: ContactCrypto,
    @Inject(PHOTO_STORAGE) private readonly storage: PhotoStorage,
  ) {}

  async view(token: string): Promise<FinderContact> {
    return this.describe(this.prisma, this.matchOf(token));
  }

  /** A yes accepts for the owner and tells them; a no is the last word on the pair. */
  async answer({ token, grant }: ContactAnswer): Promise<FinderContact> {
    const matchId = this.matchOf(token);
    await this.prisma.$transaction(
      async (tx) => {
        await this.lock(tx, matchId);
        const match = await this.find(tx, matchId);
        const { contactRequest: request, lostReport, sighting } = match;
        // Saying the same twice changes nothing.
        if (request?.status === (grant ? 'GRANTED' : 'DECLINED')) return;
        if (!canAnswer(match)) throw closed();

        await tx.contactRequest.update({
          where: { matchId },
          data: { status: grant ? 'GRANTED' : 'DECLINED', answeredAt: new Date() },
        });
        if (!grant) return;
        const ownerUserId = lostReport.ownerUserId!;
        await this.decisions.acceptGranted(tx, ownerUserId, matchId);
        await this.notifications.notify(tx, {
          key: 'CONTACT_PERMISSION_GRANTED',
          recipient: { userId: ownerUserId },
          entity: { type: 'SIGHTING', id: sighting.id },
          occurrence: request!.id,
          params: { lostReportId: lostReport.id },
        });
      },
      { timeout: TIMEOUT_MS },
    );
    return this.describe(this.prisma, matchId);
  }

  /**
   * "It is not their animal": the report no longer has the sighting, cannot ask for
   * it again, and is put in front of the administration.
   */
  async undo({ token, reason = 'OTHER' }: ContactUndo): Promise<FinderContact> {
    const matchId = this.matchOf(token);
    await this.prisma.$transaction(
      async (tx) => {
        await this.lock(tx, matchId);
        const match = await this.find(tx, matchId);
        const { status, lostReport, sighting, contactRequest } = match;
        if (!canUndo(match)) {
          if (contactRequest?.status === 'DECLINED') return;
          throw closed();
        }

        if (status === 'ACCEPTED') {
          await tx.match.update({
            where: { id: matchId },
            data: { status: 'REJECTED', holdsSighting: true },
          });
          await logDecision(tx, match, 'REJECTED');
        }
        if ((status === 'ACCEPTED' && match.holdsSighting) || foundThrough(match)) {
          await this.matches.release(tx, sighting.id, lostReport.animalId);
        }
        await this.decline(tx, match);
        await tx.complaint.create({ data: { lostReportId: lostReport.id, reason } });
        const { ownerUserId } = lostReport;
        if (ownerUserId) {
          await silenceAlert(tx, this.notifications, {
            ownerUserId,
            lostReportId: lostReport.id,
            sightingId: sighting.id,
          });
        }
      },
      { timeout: TIMEOUT_MS },
    );
    return this.describe(this.prisma, matchId);
  }

  private matchOf(token: string): string {
    const matchId = this.links.read(token);
    if (!matchId) throw new AppError('LINK_EXPIRED', 400);
    return matchId;
  }

  /**
   * Gone once the sighting is anonymous, or a shelter's: whoever brought the animal
   * there no longer answers for it. Gone too some time after the report ended, so
   * that an old email in somebody else's hands does nothing.
   */
  private async find(tx: Tx, matchId: string) {
    const match = await tx.match.findUnique({ where: { id: matchId }, include: WITH_CONTEXT });
    const report = match?.lostReport;
    // One taken down while it was open has no date of its own to end on.
    const ended = report?.closedAt ?? report?.archivedAt ?? report?.withdrawnAt;
    const over = ended && ended.getTime() < Date.now() - LINK_DAYS_AFTER_CLOSING * DAY_MS;
    if (!match || over || match.sighting.anonymizedAt || match.sighting.shelterId) {
      throw new AppError('LINK_EXPIRED', 400);
    }
    return match;
  }

  /**
   * The account of the owner, the report and the sighting, the order every decision
   * and every account deletion lock them in. One being deleted is waited for, and
   * then its report reads as closed.
   */
  private async lock(tx: Tx, matchId: string): Promise<void> {
    const { lostReportId, sightingId, lostReport } = await this.find(tx, matchId);
    await tx.$queryRaw`SELECT id FROM users WHERE id = ${lostReport.ownerUserId}::uuid FOR SHARE`;
    await tx.$queryRaw`SELECT id FROM lost_reports WHERE id = ${lostReportId}::uuid FOR SHARE`;
    await tx.$queryRaw`SELECT id FROM sightings WHERE id = ${sightingId}::uuid FOR UPDATE`;
  }

  /** Records the no, also when nobody had been asked. */
  private async decline(tx: Tx, match: Found): Promise<void> {
    const { id: matchId, lostReport } = match;
    const owner = lostReport.ownerUserId;
    const answered = { status: 'DECLINED' as const, answeredAt: new Date() };
    await tx.contactRequest.upsert({
      where: { matchId },
      update: answered,
      create: {
        ...answered,
        matchId,
        requestedByUserId: owner,
        // As the account would ask for it, also after being deleted and made again.
        requesterDigest: owner
          ? (await this.permissions.hold(tx, owner)).digest
          : this.crypto.digest(matchId),
        expiresAt: new Date(Date.now() + ANSWER_WINDOW_MS),
      },
    });
  }

  private async describe(tx: Tx, matchId: string): Promise<FinderContact> {
    const match = await this.find(tx, matchId);
    const { lostReport, sighting, contactRequest } = match;
    const visibility = isReportPublic(lostReport, new Date());
    const status = contactRequest?.status;
    return {
      report: visibility ? toPublicLostReport(lostReport, visibility, this.storage) : null,
      sightingId: sighting.id,
      canAnswer: canAnswer(match),
      answer: status === 'GRANTED' ? true : status === 'DECLINED' ? false : null,
      expiresAt: canAnswer(match) ? contactRequest!.expiresAt.toISOString() : null,
      confirmed: isConfirmed(match),
      canUndo: canUndo(match),
    };
  }
}

type Found = Awaited<ReturnType<FinderContactService['find']>>;

function canAnswer({ contactRequest, lostReport, sighting }: Found): boolean {
  return (
    contactRequest?.status === 'PENDING' &&
    contactRequest.expiresAt > new Date() &&
    lostReport.status === 'OPEN' &&
    lostReport.ownerUserId !== null &&
    (sighting.status === 'ACTIVE' || sighting.status === 'CONFIRMED')
  );
}

/**
 * Whether the report closed saying the animal was found through this sighting,
 * and put it away for it.
 */
function foundThrough({ id, holdsSighting, lostReport, sighting }: Found): boolean {
  const putAway =
    sighting.status === 'ARCHIVED' ||
    (sighting.status === 'CLOSED' && sighting.closeCause === 'REPORT_CLOSED');
  return lostReport.resolvingMatchId === id && holdsSighting && putAway;
}

const isConfirmed = (match: Found): boolean => match.status === 'ACCEPTED' || foundThrough(match);

/** A report that once had the sighting as its animal can be told it was wrong. */
function canUndo(match: Found): boolean {
  if (isConfirmed(match)) return true;
  return match._count.decisions > 0 && match.contactRequest?.status !== 'DECLINED';
}
