// Where a tap on a notification leads. It can come long after the message left, so
// the answer says how what it was about stands now.
import { appConfig, formatCode, NOTIFICATIONS } from '@huellas/shared';
import type { NotificationDestination, NotificationState } from '@huellas/shared';
import { Injectable } from '@nestjs/common';
import { AppError } from '../common/app-error.js';
import type { SessionUser } from '../common/ports/session.port.js';
import { PUBLIC_SIGHTING } from '../common/views/public-sighting.js';
import { PrismaService } from '../database/prisma.service.js';
import { ContactLinks } from '../matches/contact-links.js';
import type { MatchStatus, Notification } from '../generated/prisma/client.js';
import { reportState, sightingState } from './current-state.js';
import { NotificationTracking } from './tracking.js';
import type { Reader } from './tracking.js';

const notFound = () => new AppError('NOT_FOUND', 404);

/** How an answer to a pair reads for whoever was only told about something new. */
const PAIR_STATES: Record<MatchStatus, NotificationState> = {
  PENDING: 'CURRENT',
  ACCEPTED: 'CONFIRMED',
  REJECTED: 'DECIDED',
  UNSURE: 'DECIDED',
  BLOCKED: 'CONFIRMED_ELSEWHERE',
  CLOSED: 'CLOSED',
};

/** What can only be answered or taken back with the token of the pair. */
const TAKES_A_TOKEN: readonly Notification['key'][] = [
  'CONTACT_PERMISSION_REQUESTED',
  'SIGHTING_CONFIRMED',
];

type Found = Omit<NotificationDestination, 'key' | 'destination'> & {
  destination?: NotificationDestination['destination'];
};

@Injectable()
export class Destinations {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tracking: NotificationTracking,
    private readonly contactLinks: ContactLinks,
  ) {}

  async of(id: string, user: SessionUser | null): Promise<NotificationDestination> {
    const { message, signedIn } = await this.read(id, user);
    const { destination } = NOTIFICATIONS[message.key];
    const found = { key: message.key, destination, ...(await this.find(message)) };
    const answers = signedIn && TAKES_A_TOKEN.includes(message.key);
    const contactToken = answers ? await this.contactTokenOf(message) : undefined;
    return { ...found, ...(contactToken && { contactToken }) };
  }

  /** Records the tap of whoever the message was for. */
  async opened(id: string, user: SessionUser | null): Promise<void> {
    const { reader } = await this.read(id, user);
    await this.tracking.recordOpening(id, reader);
  }

  /**
   * The message, if the person asking is who it was for. Somebody who reported
   * or was invited without an account has no session: what they are led to is
   * public or asks to sign in anyway.
   */
  private async read(
    id: string,
    user: SessionUser | null,
  ): Promise<{ message: Notification; reader: Reader; signedIn?: true }> {
    const message = await this.prisma.notification.findUnique({ where: { id } });
    if (!message) throw notFound();
    const { recipientUserId, recipientSightingId, recipientShelterId } = message;

    let owner = recipientUserId;
    if (recipientSightingId) {
      const sighting = await this.prisma.sighting.findUniqueOrThrow({
        where: { id: recipientSightingId },
        select: { authorUserId: true },
      });
      owner = sighting.authorUserId;
      if (!owner) return { message, reader: { sightingId: recipientSightingId } };
    }
    // An invitation to an address with no account: what it leads to is the panel,
    // which asks to sign in and shows it to that address alone.
    if (!owner && !recipientShelterId && message.key === 'SHELTER_MEMBER_INVITE') {
      return { message, reader: {} };
    }
    if (!owner && !recipientShelterId) throw notFound();
    if (!user) throw new AppError('UNAUTHORIZED', 401);

    const theirs = recipientShelterId
      ? (await this.prisma.shelterMember.count({
          where: { shelterId: recipientShelterId, userId: user.userId, status: 'ACTIVE' },
        })) > 0
      : owner === user.userId;
    if (!theirs) throw notFound();
    // A sighting keeps being the recipient even when it is read from its account.
    const reader = recipientSightingId
      ? { sightingId: recipientSightingId }
      : { userId: user.userId };
    return { message, reader, signedIn: true };
  }

  /** What the email about the same thing carries in its link. */
  private async contactTokenOf({ entityId, params }: Notification): Promise<string | undefined> {
    const { lostReportId } = params as { lostReportId: string };
    const match = await this.prisma.match.findUnique({
      where: { sightingId_lostReportId: { sightingId: entityId!, lostReportId } },
      select: { id: true },
    });
    return match ? this.contactLinks.token(match.id) : undefined;
  }

  private async find(message: Notification): Promise<Found> {
    const { destination } = NOTIFICATIONS[message.key];
    if (message.key.startsWith('ZONE_')) return this.zoneAlerts(message);
    const id = message.entityId!;
    const entity = { type: message.entityType!, id };

    switch (destination) {
      case 'MATCHED_SIGHTING':
        return this.pair(message);
      case 'OWN_REPORT':
      case 'PUBLIC_REPORT':
        return this.report(id);
      case 'OWN_SIGHTING':
        return message.entityType === 'TRANSFER'
          ? this.handedOver(message, id)
          : this.ownSighting(message, id);
      default:
        return { state: 'CURRENT', entity };
    }
  }

  private async report(id: string): Promise<Found> {
    const report = await this.prisma.lostReport.findUnique({
      where: { id },
      include: { shortCode: { select: { code: true } } },
    });
    const state = report ? reportState(report) : 'UNAVAILABLE';
    if (state === 'UNAVAILABLE') return { state };
    const { shortCode } = report!;
    return {
      state,
      reportId: id,
      ...(shortCode && { reportCode: formatCode(shortCode.code, appConfig.codePrefix) }),
    };
  }

  private async publicSighting(id: string): Promise<Found> {
    const sighting = await this.prisma.sighting.findUnique({
      where: { id },
      include: PUBLIC_SIGHTING,
    });
    const state = sighting ? sightingState(sighting) : 'UNAVAILABLE';
    return state === 'UNAVAILABLE' ? { state } : { state, sightingId: id };
  }

  /** The sighting of a handover, which its author can act on while no shelter has it. */
  private async handedOver(message: Notification, transferId: string): Promise<Found> {
    const transfer = await this.prisma.transfer.findUnique({
      where: { id: transferId },
      select: { sighting: { select: { id: true, shelterId: true } } },
    });
    const sighting = transfer?.sighting;
    if (!sighting) return { state: 'UNAVAILABLE' };
    if (!sighting.shelterId) return this.ownSighting(message, sighting.id);
    return { destination: 'PUBLIC_SIGHTING', ...(await this.publicSighting(sighting.id)) };
  }

  private async ownSighting({ key }: Notification, id: string): Promise<Found> {
    const sighting = await this.prisma.sighting.findUnique({
      where: { id },
      include: PUBLIC_SIGHTING,
    });
    if (!sighting) return { state: 'UNAVAILABLE' };
    const reverted = key === 'SIGHTING_CONFIRMED' && sighting.status === 'ACTIVE';
    const confirmed = key === 'SIGHTING_CONFIRMED' && sighting.status === 'CONFIRMED';
    const state = reverted ? 'REVERTED' : confirmed ? 'CURRENT' : sightingState(sighting);
    return { state, sightingId: id };
  }

  private async pair({ key, entityId, params }: Notification): Promise<Found> {
    const sightingId = entityId!;
    const reportId = (params as { lostReportId: string }).lostReportId;
    const match = await this.prisma.match.findUnique({
      where: { sightingId_lostReportId: { sightingId, lostReportId: reportId } },
      include: { lostReport: true, sighting: { include: PUBLIC_SIGHTING } },
    });
    if (!match) return { state: 'UNAVAILABLE' };

    const report = reportState(match.lostReport);
    const sighting = sightingState(match.sighting);
    if (report === 'UNAVAILABLE' || sighting === 'UNAVAILABLE') return { state: 'UNAVAILABLE' };
    // News of a possible sighting are stale once the pair has any answer.
    const answered = PAIR_STATES[match.status];
    const news = key === 'SIGHTING_LINKED' || key === 'STRONG_MATCH';
    const state =
      report !== 'CURRENT'
        ? report
        : answered !== 'CURRENT' && (news || match.status === 'BLOCKED' || answered === 'CLOSED')
          ? answered
          : sighting === 'ARCHIVED' || sighting === 'CLOSED'
            ? sighting
            : 'CURRENT';
    return { state, reportId, matchId: match.id, sightingId };
  }

  /** The only thing a message was about, or the list when there were several. */
  private async zoneAlerts({ dedupeKey, recipientUserId }: Notification): Promise<Found> {
    const alerts = await this.prisma.zoneAlert.findMany({
      where: { userId: recipientUserId!, messageKey: dedupeKey },
      orderBy: { createdAt: 'asc' },
    });
    const [first] = alerts;
    if (!first) return { state: 'UNAVAILABLE' };
    if (alerts.length > 1) {
      return { destination: 'ZONE_DIGEST', state: 'CURRENT', since: first.createdAt.toISOString() };
    }
    return first.lostReportId
      ? { destination: 'PUBLIC_REPORT', ...(await this.report(first.lostReportId)) }
      : { destination: 'PUBLIC_SIGHTING', ...(await this.publicSighting(first.sightingId!)) };
  }
}
