import { Inject, Injectable, Optional } from '@nestjs/common';
import {
  CATALOG_TEXTS,
  NOTIFICATIONS,
  NOTIFICATION_TEXTS,
  appConfig,
  formatCode,
} from '@huellas/shared';
import type { Message } from '@huellas/shared';
import { CHALLENGE_SECRETS } from '../auth/index.js';
import type { ChallengeSecrets } from '../auth/index.js';
import type { Tx } from '../common/ports/tx.js';
import type { Notification } from '../generated/prisma/client.js';
import { reportLinkToken } from '../lost-reports/report-link.js';
import { mediaUrl } from '../photos/media-url.js';
import { sightingLinkToken } from '../sightings/sighting-tokens.js';
import { isOutdated } from './current-state.js';
import { EMAIL_TEXTS } from './texts.es.js';
import { composeZoneMessage, isZoneKey } from './zone-messages.js';

export const WEB_URL = Symbol('WebUrl');
export const API_URL = Symbol('ApiUrl');
export const REPLY_TO = Symbol('ReplyTo');

export interface Composed {
  /** Texts with `{placeholders}`, and the values that fill them. */
  title: string;
  body: string;
  values: Record<string, string | number>;
  link?: string;
  /** Public photos shown in the email. */
  images?: string[];
  replyTo?: string;
}

/** Thrown inside the composer when what the message is about no longer exists. */
class Gone extends Error {}

function present<Value>(value: Value | null | undefined): Value {
  if (value === null || value === undefined) throw new Gone();
  return value;
}

/**
 * Writes a message when it is sent, from the identifiers of its row, so that no
 * text or personal data waits in the outbox.
 */
@Injectable()
export class Composer {
  constructor(
    @Inject(WEB_URL) private readonly webUrl: string,
    @Inject(API_URL) private readonly apiUrl: string,
    @Optional() @Inject(CHALLENGE_SECRETS) private readonly challenges?: ChallengeSecrets,
    @Optional() @Inject(REPLY_TO) private readonly replyTo?: string,
  ) {}

  /** `null` when there is nothing left to say. */
  async compose(
    tx: Tx,
    row: Notification,
    params: Record<string, string>,
  ): Promise<Composed | null> {
    const texts = NOTIFICATION_TEXTS.es[row.key];
    const message: Message =
      'title' in texts ? texts : (texts as Record<string, Message>)[params.variant!]!;

    try {
      if (await isOutdated(tx, row)) return null;
      const values: Record<string, string | number> = { brand: appConfig.displayName };
      if (isZoneKey(row.key)) {
        const zone = await composeZoneMessage(tx, row, params);
        if (!zone) return null;
        const link = await this.linkFor(tx, row, params);
        return { ...zone, values: { ...values, ...zone.values }, link };
      }
      const needed = new Set(
        [...`${message.title} ${message.body}`.matchAll(/\{(\w+)\}/g)].map((match) => match[1]!),
      );
      let replyTo: string | undefined;
      const link = await this.linkFor(tx, row, params);

      for (const name of needed) {
        if (name === 'brand' || name === 'link') continue;
        if (name === 'details') {
          const interest = present(
            await tx.adoptionInterest.findUnique({ where: { id: present(row.entityId) } }),
          );
          values.details = [interest.name, interest.email, interest.phone, interest.message]
            .filter(Boolean)
            .join(' · ');
          replyTo = interest.email;
          continue;
        }
        values[name] = await this.valueFor(tx, name, row, params);
      }
      const images = await this.imagesFor(tx, row, params);
      const composed = { title: message.title, body: message.body, values, link, images, replyTo };
      // Somebody whose content was taken down is asked to answer, if answers are read.
      if (row.key !== 'CONTENT_REMOVED' || row.channel !== 'EMAIL' || !this.replyTo) {
        return composed;
      }
      return { ...composed, body: `${message.body} ${EMAIL_TEXTS.appeal}`, replyTo: this.replyTo };
    } catch (error) {
      if (error instanceof Gone) return null;
      throw error;
    }
  }

  /** Whoever is asked for their contact sees the photos of the report asking. */
  private async imagesFor(tx: Tx, row: Notification, params: Record<string, string>) {
    if (row.key !== 'CONTACT_PERMISSION_REQUESTED') return undefined;
    const photos = await tx.photo.findMany({
      where: { lostReportId: this.reportId(row, params), lostReport: { status: 'OPEN' } },
      orderBy: { position: 'asc' },
      select: { id: true },
    });
    // Nothing to judge by means the report is gone, and with it the question.
    if (photos.length === 0) throw new Gone();
    return photos.map(({ id }) => `${this.apiUrl}${mediaUrl('', id, 'medium', { signed: false })}`);
  }

  private async linkFor(tx: Tx, row: Notification, params: Record<string, string>) {
    if (row.key === 'LOGIN_CODE') return this.signInLink(tx, row);
    if (NOTIFICATIONS[row.key].destination === 'NONE') return undefined;
    // Secrets go in the fragment, which browsers never send to a server.
    if (row.key === 'LOGIN_LINK') {
      const challenge = present(
        await tx.authChallenge.findUnique({ where: { id: present(row.entityId) } }),
      );
      return `${this.webUrl}/e#${this.secretFor(challenge)}`;
    }
    // Only emails carry what answers without signing in. A push crosses other
    // services and waits on a lock screen: it opens the application, no more.
    const token =
      row.channel === 'EMAIL'
        ? (params.token ?? (await this.actionToken(tx, row, params)))
        : undefined;
    if (token) return `${this.webUrl}/e#${token}`;
    // The web application opens the right screen and records the tap.
    return `${this.webUrl}/n/${row.id}`;
  }

  /** What lets somebody answer from the email without signing in. */
  private async actionToken(tx: Tx, row: Notification, params: Record<string, string>) {
    const { key, recipientUserId, recipientSightingId, entityId } = row;
    if (key === 'REPORT_REMINDER' || key === 'REPORT_ARCHIVED') {
      const user = await tx.user.findUnique({ where: { id: recipientUserId! } });
      return user?.email ? reportLinkToken(entityId!, user.email) : undefined;
    }
    // A shelter that took the animal leaves its author nothing to do.
    const answered =
      key === 'CUSTODY_CHECK' || (key === 'TRANSFER_RESOLVED' && params.variant !== 'accepted');
    if (!answered || !recipientSightingId) return undefined;
    // The link they were given when they published, which has not been replaced.
    const link = await tx.magicLink.findFirst({
      where: { sightingId: recipientSightingId, revokedAt: null },
      select: { id: true },
    });
    return link ? sightingLinkToken(link.id) : undefined;
  }

  /**
   * The email with a code to sign in carries a link too, which no number of wrong
   * codes blocks. The codes that prove or change an address carry none.
   */
  private async signInLink(tx: Tx, row: Notification): Promise<string | undefined> {
    const challenge = await tx.authChallenge.findUnique({ where: { id: present(row.entityId) } });
    if (challenge?.kind !== 'LOGIN_CODE') return undefined;
    return `${this.webUrl}/e#${this.secretFor({ id: challenge.id, kind: 'LOGIN_LINK' })}`;
  }

  private secretFor(challenge: Parameters<ChallengeSecrets['secretFor']>[0]): string {
    if (!this.challenges) throw new Error('No source of sign-in secrets');
    return this.challenges.secretFor(challenge);
  }

  private async valueFor(
    tx: Tx,
    name: string,
    row: Notification,
    params: Record<string, string>,
  ): Promise<string | number> {
    switch (name) {
      case 'name':
        return this.animalName(tx, row, params);
      case 'code':
        if (params.code) return params.code;
        if (row.key === 'LOGIN_CODE') {
          const challenge = present(
            await tx.authChallenge.findUnique({ where: { id: present(row.entityId) } }),
          );
          return this.secretFor(challenge);
        }
        return formatCode(
          present(
            await tx.shortCode.findUnique({ where: { lostReportId: this.reportId(row, params) } }),
          ).code,
          appConfig.codePrefix,
        );
      case 'score': {
        const match = await tx.match.findUnique({
          where: {
            sightingId_lostReportId: {
              sightingId: present(row.entityId),
              lostReportId: this.reportId(row, params),
            },
          },
        });
        return present(match?.score);
      }
      case 'shelter':
        return this.shelterName(tx, row, params);
      case 'reason':
        return this.reason(tx, row, params);
      case 'count':
        return params.count ?? 1;
      default:
        return present(params[name]);
    }
  }

  private reportId(row: Notification, params: Record<string, string>): string {
    return present(row.entityType === 'LOST_REPORT' ? row.entityId : params.lostReportId);
  }

  private async animalName(
    tx: Tx,
    row: Notification,
    params: Record<string, string>,
  ): Promise<string> {
    if (row.entityType === 'INTEREST') {
      const interest = present(
        await tx.adoptionInterest.findUnique({
          where: { id: present(row.entityId) },
          include: { animal: true },
        }),
      );
      return interest.animal.name ?? EMAIL_TEXTS.animal;
    }
    if (row.entityType === 'TRANSFER') {
      const transfer = present(
        await tx.transfer.findUnique({
          where: { id: present(row.entityId) },
          include: { animal: true },
        }),
      );
      return transfer.animal?.name ?? EMAIL_TEXTS.animal;
    }
    const report = present(
      await tx.lostReport.findUnique({ where: { id: this.reportId(row, params) } }),
    );
    if (report.name) return report.name;
    return row.recipientUserId === report.ownerUserId
      ? EMAIL_TEXTS.yourAnimal[report.species]
      : EMAIL_TEXTS.animal;
  }

  private async shelterName(
    tx: Tx,
    row: Notification,
    params: Record<string, string>,
  ): Promise<string> {
    const id = present(row.entityId);
    if (row.entityType === 'TRANSFER') {
      const transfer = await tx.transfer.findUnique({
        where: { id },
        include: { toShelter: true },
      });
      return present(transfer?.toShelter).name;
    }
    if (row.entityType === 'MEMBERSHIP') {
      const member = await tx.shelterMember.findUnique({
        where: { id },
        include: { shelter: true },
      });
      return present(member).shelter.name;
    }
    if (params.changeId) {
      const change = await tx.shelterChange.findUnique({
        where: { id: params.changeId },
        include: { shelter: true },
      });
      return present(change).shelter.name;
    }
    if (row.entityType === 'VERIFICATION') {
      return present(await tx.verificationRequest.findUnique({ where: { id } })).organisationName;
    }
    const shelterId = row.entityType === 'SHELTER' ? id : present(params.shelterId);
    return present(await tx.shelter.findUnique({ where: { id: shelterId } })).name;
  }

  private async reason(tx: Tx, row: Notification, params: Record<string, string>): Promise<string> {
    const id = present(row.entityId);
    if (params.changeId) {
      const change = await tx.shelterChange.findUnique({ where: { id: params.changeId } });
      return present(change?.rejectionReason);
    }
    if (row.entityType === 'VERIFICATION') {
      const request = present(await tx.verificationRequest.findUnique({ where: { id } }));
      return present(
        request.status === 'REVOKED' ? request.revocationReason : request.rejectionReason,
      );
    }
    const complaint = present(await tx.complaint.findUnique({ where: { id } }));
    return CATALOG_TEXTS.es.complaintReasons[complaint.reason];
  }
}
