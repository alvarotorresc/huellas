import { Inject, Injectable, Optional } from '@nestjs/common';
import {
  CATALOG_TEXTS,
  NOTIFICATIONS,
  NOTIFICATION_TEXTS,
  DEFAULT_LOCALE,
  WARNING_TEXTS,
  appConfig,
  formatCode,
  isSightingPublic,
} from '@huellas/shared';
import type { PushKey, PushText } from '@huellas/shared';
import { CHALLENGE_SECRETS } from '../auth/index.js';
import type { ChallengeSecrets } from '../auth/index.js';
import type { PushAction } from '../common/ports/push-sender.port.js';
import type { Tx } from '../common/ports/tx.js';
import { PUBLIC_SIGHTING, shelterInput } from '../common/views/public-sighting.js';
import type { Notification } from '../generated/prisma/client.js';
import { reportLinkToken } from '../lost-reports/report-link.js';
import { fill, renderEmail } from '../mail/template.js';
import type { EmailContent, EmailPhoto, Values } from '../mail/template.js';
import { REASONS } from '../mail/texts.es.js';
import { mediaUrl } from '../photos/media-url.js';
import { PHOTO_WITH_OWNER, TAKEN_DOWN, isPhotoPublic } from '../photos/photo-visibility.js';
import { sightingLinkToken } from '../sightings/sighting-tokens.js';
import { isOutdated } from './current-state.js';
import {
  CONFIRM_CODE_TEXT,
  EMAIL_TEXTS,
  INTEREST_FACTS,
  INTEREST_SUBJECT,
  REPORT_PHOTO_ALT,
  SIGHTING_TEXTS,
  WITHOUT_PHOTO,
  isOneText,
} from './email-texts.es.js';
import type { EmailText } from './email-texts.es.js';
import { writtenMoment } from './moment.js';
import { PLACEHOLDER_TEXTS } from './texts.es.js';
import { composeZoneMessage, isZoneKey } from './zone-messages.js';

export const WEB_URL = Symbol('WebUrl');
export const API_URL = Symbol('ApiUrl');
export const REPLY_TO = Symbol('ReplyTo');

export type Composed =
  | { email: EmailContent; replyTo?: string }
  | { push: { title: string; body: string; url?: string; actions?: PushAction[] } };

/** What an email adds to the words of its key once the database is read. */
interface Details {
  text: EmailText;
  values: Values;
  link?: string;
  photos?: EmailPhoto[];
  /** Instead of the button that opens the link. */
  button?: { label: string; url: string };
  replyTo?: string;
}

/** The widest a photo is shown, and the tallest, so that the button stays close. */
const PHOTO_WIDTH = 534;
const PHOTO_HEIGHT = 400;

/**
 * Why it arrives. What is written for a person may go to the mailbox of a shelter,
 * and what is written for that mailbox may reach one of its people.
 */
function footerFor(row: Notification, { reason, role }: EmailText) {
  if (row.recipientShelterId) {
    return reason === REASONS.sighter
      ? { reason: REASONS.shelter, role: 'shelters' as const }
      : { reason, role };
  }
  return { reason: reason === REASONS.shelter ? REASONS.member : reason, role };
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
    try {
      if (await isOutdated(tx, row)) return null;
      return row.channel === 'PUSH'
        ? await this.push(tx, row, params)
        : await this.email(tx, row, params);
    } catch (error) {
      if (error instanceof Gone) return null;
      throw error;
    }
  }

  /** A few words for a locked screen, with buttons that only open a screen. */
  private async push(
    tx: Tx,
    row: Notification,
    params: Record<string, string>,
  ): Promise<Composed | null> {
    const zone = isZoneKey(row.key) ? await composeZoneMessage(tx, row, params) : undefined;
    if (zone === null) return null;
    let text: PushText;
    if (zone) {
      text = zone;
    } else {
      const worded = NOTIFICATION_TEXTS.es[row.key as PushKey];
      text = 'title' in worded ? worded : (worded as Record<string, PushText>)[params.variant!]!;
    }

    let { body } = text;
    if (text.bodyWithoutPhoto) {
      const photos = await tx.photo.count({ where: { sightingId: row.entityId! } });
      if (photos === 0) body = text.bodyWithoutPhoto;
    }
    const url = await this.linkFor(tx, row, params);
    const values = zone ? zone.values : await this.valuesFor(tx, [text.title, body], row, params);

    let actions: PushAction[] | undefined;
    if (url && text.actions) {
      actions = text.actions.map((label) => ({ title: label, url }));
      if (zone?.seenReport) {
        const { button, reportId } = zone.seenReport;
        const code = await this.reportCode(tx, reportId);
        actions[button]!.url =
          `${this.webUrl}/${DEFAULT_LOCALE}/sighting?report=${encodeURIComponent(code)}`;
      }
    }
    return { push: { title: fill(text.title, values), body: fill(body, values), url, actions } };
  }

  private async email(
    tx: Tx,
    row: Notification,
    params: Record<string, string>,
  ): Promise<Composed> {
    const details = await this.details(tx, row, params);
    const { link, photos = [] } = details;
    let { text, replyTo } = details;
    if (text.answered && this.replyTo) {
      const { preview = text.preview, paragraphs = [], notes = [] } = text.answered;
      replyTo = this.replyTo;
      text = {
        ...text,
        preview,
        paragraphs: [...text.paragraphs, ...paragraphs],
        notes: [...(text.notes ?? []), ...notes],
      };
    }
    const { reason, role } = footerFor(row, text);

    const code =
      row.key === 'LOGIN_CODE' || params.code
        ? String(await this.valueFor(tx, 'code', row, params))
        : undefined;
    const written = [
      text.subject,
      text.preview,
      text.heading,
      ...text.paragraphs,
      ...(text.notes ?? []),
      ...(text.facts ?? []).flat(),
      ...photos.map((photo) => photo.alt),
      text.button,
      text.link,
      reason,
    ];
    const values = {
      ...(await this.valuesFor(tx, written, row, params, details.values)),
      ...details.values,
    };

    const email = renderEmail(
      {
        subject: text.subject,
        preview: text.preview,
        tag: text.tag,
        banner: text.banner,
        heading: text.heading,
        paragraphs: text.paragraphs,
        code,
        photos,
        button:
          details.button ??
          (text.button && link
            ? { label: text.button, url: link, secondary: text.secondary }
            : undefined),
        facts: text.facts,
        warning: text.warns ? WARNING_TEXTS.es.SCAM_WARNING : undefined,
        notes: text.notes?.map((note) => (note === '{link}' ? { url: link! } : note)),
        link: text.link && link ? { label: text.link, url: link } : undefined,
        reason,
        role,
        values,
      },
      this.webUrl,
    );
    return { email, replyTo };
  }

  /** The words of an email, and what only the database can add to them. */
  private async details(
    tx: Tx,
    row: Notification,
    params: Record<string, string>,
  ): Promise<Details> {
    const wordings = present(EMAIL_TEXTS[row.key]);
    const text = isOneText(wordings) ? wordings : wordings[params.variant!]!;
    const link = await this.linkFor(tx, row, params);
    const details: Details = { text, values: {}, link };

    switch (row.key) {
      case 'LOGIN_CODE': {
        const challenge = present(
          await tx.authChallenge.findUnique({ where: { id: present(row.entityId) } }),
        );
        return challenge.kind === 'LOGIN_CODE' ? details : { ...details, text: CONFIRM_CODE_TEXT };
      }
      case 'SIGHTING_LINKED':
      case 'STRONG_MATCH':
        return this.sightingNews(tx, row, details);
      case 'CONTACT_PERMISSION_REQUESTED':
        return { ...details, photos: await this.reportPhotos(tx, row, params) };
      case 'SHELTER_ADOPTION_INTEREST':
        return this.interest(tx, row, details);
      default:
        return details;
    }
  }

  /**
   * The photo, the area and the time of a sighting, only while anybody may see
   * them. A photo marked as sensitive never goes into an email.
   */
  private async sightingNews(tx: Tx, row: Notification, details: Details): Promise<Details> {
    const sighting = await tx.sighting.findUnique({
      where: { id: present(row.entityId) },
      include: PUBLIC_SIGHTING,
    });
    const holder = sighting?.shelter ? shelterInput(sighting.shelter) : undefined;
    const seen = sighting && isSightingPublic(sighting, holder) ? sighting : undefined;
    const photo = seen && (await this.publicPhoto(tx, seen.id));

    let { text } = details;
    if (!photo) text = { ...text, ...WITHOUT_PHOTO[row.key as keyof typeof WITHOUT_PHOTO] };
    if (!seen) return { ...details, text };

    const { publicLat: lat, publicLng: lng } = seen;
    const point = lat === null || lng === null ? null : { lat, lng };
    const { where, when, now, heldByReporter, heldByShelter } = SIGHTING_TEXTS;
    const facts: [string, string][] = [];
    if (seen.areaLabel) facts.push([where, '{area}']);
    facts.push([when, '{moment}']);
    if (seen.inCustody) facts.push([now, seen.shelter ? heldByShelter : heldByReporter]);

    const species = CATALOG_TEXTS.es.species[seen.species].toLowerCase();
    return {
      ...details,
      text: { ...text, tag: SIGHTING_TEXTS[seen.inCustody ? 'found' : 'seen'], facts },
      values: {
        area: seen.areaLabel ?? '',
        moment: writtenMoment(seen.occurredAt, point),
        species,
        ...(seen.shelter && { shelter: seen.shelter.name }),
      },
      photos: photo && [
        { ...photo, alt: seen.inCustody ? SIGHTING_TEXTS.foundPhoto : SIGHTING_TEXTS.seenPhoto },
      ],
    };
  }

  /** The photo of a sighting, if the address of it opens for anybody right now. */
  private async publicPhoto(tx: Tx, sightingId: string) {
    const photo = await tx.photo.findFirst({
      where: { sightingId },
      orderBy: { position: 'asc' },
      select: { ...PHOTO_WITH_OWNER, id: true, sensitive: true, width: true, height: true },
    });
    if (!photo || photo.sensitive || !isPhotoPublic(photo, new Date())) return undefined;
    const takenDown = await tx.photo.count({
      where: { storageKey: photo.storageKey, OR: TAKEN_DOWN },
    });
    if (takenDown > 0) return undefined;
    const width = Math.min(PHOTO_WIDTH, Math.round((PHOTO_HEIGHT * photo.width) / photo.height));
    return { url: this.photoUrl(photo.id), width };
  }

  private photoUrl(id: string): string {
    return `${this.apiUrl}${mediaUrl('', id, 'medium', { signed: false })}`;
  }

  /** Whoever is asked for their contact sees the photos of the report asking. */
  private async reportPhotos(tx: Tx, row: Notification, params: Record<string, string>) {
    const photos = await tx.photo.findMany({
      where: { lostReportId: this.reportId(row, params), lostReport: { status: 'OPEN' } },
      orderBy: { position: 'asc' },
      select: { id: true },
    });
    // Nothing to judge by means the report is gone, and with it the question.
    if (photos.length === 0) throw new Gone();
    return photos.map(({ id }, at) => ({
      url: this.photoUrl(id),
      alt: REPORT_PHOTO_ALT.replace('{n}', String(at + 1)),
    }));
  }

  /** What somebody who asks about an adoption wrote, one thing on each line. */
  private async interest(tx: Tx, row: Notification, details: Details): Promise<Details> {
    const interest = present(
      await tx.adoptionInterest.findUnique({
        where: { id: present(row.entityId) },
        include: { animal: true },
      }),
    );
    const values = {
      person: interest.name,
      email: interest.email,
      phone: interest.phone ?? '',
      message: interest.message ?? '',
    };
    const facts = INTEREST_FACTS.filter(([, field]) => values[field]).map(
      ([label, field]): [string, string] => [label, `{${field}}`],
    );
    const name = interest.animal.name ?? PLACEHOLDER_TEXTS.animal;
    const subject = encodeURIComponent(fill(INTEREST_SUBJECT, { name }));
    // Encoded, so that an address cannot add recipients or a body of its own.
    const address = encodeURIComponent(interest.email).replace('%40', '@');
    return {
      ...details,
      text: { ...details.text, facts, button: undefined },
      values,
      button: { label: details.text.button!, url: `mailto:${address}?subject=${subject}` },
      replyTo: interest.email,
    };
  }

  private async reportCode(tx: Tx, reportId: string): Promise<string> {
    const code = present(await tx.shortCode.findUnique({ where: { lostReportId: reportId } }));
    return formatCode(code.code, appConfig.codePrefix);
  }

  /** The data for every `{placeholder}` of some texts that is not known yet. */
  private async valuesFor(
    tx: Tx,
    texts: (string | undefined)[],
    row: Notification,
    params: Record<string, string>,
    known: Values = {},
  ): Promise<Values> {
    const needed = new Set(
      texts.flatMap((text) => [...(text ?? '').matchAll(/\{(\w+)\}/g)].map((match) => match[1]!)),
    );
    const values: Values = {};
    for (const name of needed) {
      if (name === 'brand' || name === 'link' || name in known) continue;
      values[name] = await this.valueFor(tx, name, row, params);
    }
    return values;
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
        return this.reportCode(tx, this.reportId(row, params));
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
      return interest.animal.name ?? PLACEHOLDER_TEXTS.animal;
    }
    if (row.entityType === 'TRANSFER') {
      const transfer = present(
        await tx.transfer.findUnique({
          where: { id: present(row.entityId) },
          include: { animal: true },
        }),
      );
      return transfer.animal?.name ?? PLACEHOLDER_TEXTS.animal;
    }
    const report = present(
      await tx.lostReport.findUnique({ where: { id: this.reportId(row, params) } }),
    );
    if (report.name) return report.name;
    return row.recipientUserId === report.ownerUserId
      ? PLACEHOLDER_TEXTS.yourAnimal[report.species]
      : PLACEHOLDER_TEXTS.animal;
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
    const shelterId =
      row.entityType === 'SHELTER' ? id : present(row.recipientShelterId ?? params.shelterId);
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
