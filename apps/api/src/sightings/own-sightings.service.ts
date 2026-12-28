// What the author of a sighting does with it. Every method expects the request to
// have been checked: it acts on whatever sighting it is given.
import { isDeepStrictEqual } from 'node:util';
import {
  appConfig,
  createSightingSchema,
  criticalDedupeKey,
  EDITABLE_WHEN_CONFIRMED,
  keepsSightingAlive,
  parseCode,
  publicPoint,
} from '@levy/shared';
import type { AuthorSighting, CreateSighting, UpdateSighting } from '@levy/shared';
import { Inject, Injectable } from '@nestjs/common';
import { AppError } from '../common/app-error.js';
import { holdActiveAccount } from '../common/held-account.js';
import { CONTACT_CRYPTO } from '../common/ports/contact-crypto.port.js';
import type { ContactCrypto } from '../common/ports/contact-crypto.port.js';
import { GEO_QUERIES } from '../common/ports/geo-queries.port.js';
import type { GeoQueries } from '../common/ports/geo-queries.port.js';
import { MATCH_PORT } from '../common/ports/match.port.js';
import type { MatchPort } from '../common/ports/match.port.js';
import { MATCHING_PORT } from '../common/ports/matching.port.js';
import type { MatchingPort } from '../common/ports/matching.port.js';
import { NOTIFICATION_PORT } from '../common/ports/notification.port.js';
import type { NotificationPort } from '../common/ports/notification.port.js';
import type { Tx } from '../common/ports/tx.js';
import { StorageAllowance } from '../common/storage-allowance.js';
import { parseInput } from '../common/validation.js';
import { PrismaService } from '../database/prisma.service.js';
import { GEOCODER } from '../public/geocoder.js';
import type { Geocoder } from '../public/geocoder.js';
import { AuthorSightings } from './author-sightings.js';
import { MagicLinksService } from './magic-links.service.js';
import { columnsOf, inputOf } from './sighting-columns.js';
import { openContact, sealContact } from './sighting-contact.js';
import { SightingPhotos } from './sighting-photos.js';
import type { PhotoUpload } from './sighting-photos.js';
import {
  assertEditable,
  assertNotInTheFuture,
  LIVE_STATUSES,
  SCORED_FIELDS,
} from './sighting-rules.js';

/** Edits close together reach the owner as one message. */
const UPDATE_WINDOW_MS = 15 * 60 * 1000;

const CURRENT = {
  contact: true,
  photos: true,
  matches: { include: { lostReport: { select: { status: true, ownerUserId: true } } } },
} as const;

/**
 * The description after a partial edit, dropping what the edit leaves without
 * sense, and checked as a whole.
 */
function edited(before: CreateSighting, changes: UpdateSighting): CreateSighting {
  const given = Object.fromEntries(
    Object.entries(changes).filter(([name, value]) => name !== 'sensitive' && value !== undefined),
  );
  const result: CreateSighting = { ...before, ...given };
  // The neighbourhood shown to everybody is that of the place, not of the one left behind.
  const { location } = changes;
  const moved =
    location && (location.lat !== before.location.lat || location.lng !== before.location.lng);
  if (moved && changes.areaLabel === undefined) result.areaLabel = null;
  if (result.species !== before.species && changes.breedKey === undefined) result.breedKey = null;
  if (result.collar !== 'YES' && changes.collarColor === undefined) result.collarColor = null;
  if (!result.inCustody && changes.currentLocation === undefined) result.currentLocation = null;
  if (changes.noMarksSeen && changes.marks === undefined) result.marks = [];
  if (changes.marks?.length && changes.noMarksSeen === undefined) result.noMarksSeen = false;

  const valid = parseInput(createSightingSchema, result);
  return { ...valid, occurredAt: new Date(valid.occurredAt).toISOString() };
}

@Injectable()
export class OwnSightingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authored: AuthorSightings,
    private readonly photos: SightingPhotos,
    private readonly allowance: StorageAllowance,
    private readonly magicLinks: MagicLinksService,
    @Inject(CONTACT_CRYPTO) private readonly crypto: ContactCrypto,
    @Inject(GEO_QUERIES) private readonly geo: GeoQueries,
    @Inject(MATCHING_PORT) private readonly matching: MatchingPort,
    @Inject(MATCH_PORT) private readonly matches: MatchPort,
    @Inject(NOTIFICATION_PORT) private readonly notifications: NotificationPort,
    @Inject(GEOCODER) private readonly geocoder: Geocoder,
  ) {}

  /** The reports the finder recognises. None of them is also an answer. */
  async link(sightingId: string, reportCodes: string[]): Promise<AuthorSighting> {
    await this.prisma.$transaction(async (tx) => {
      await this.lock(tx, sightingId);
      const codes = new Set(reportCodes.map((code) => parseCode(code, appConfig.codePrefix)));
      const reports = await tx.lostReport.findMany({
        where: { shortCode: { code: { in: [...codes].filter((code) => code !== null) } } },
        select: { id: true },
      });
      if (reports.length !== codes.size) throw new AppError('REPORT_NOT_A_CANDIDATE', 409);
      // Which of them can be linked, and telling their owners, is up to the matches.
      await this.matches.endorse(
        tx,
        sightingId,
        reports.map((report) => report.id),
      );
    });
    return this.authored.get(sightingId);
  }

  async update(sightingId: string, changes: UpdateSighting): Promise<AuthorSighting> {
    const area = await this.areaOfMove(sightingId, changes);
    await this.prisma.$transaction(async (tx) => {
      const sighting = await this.lock(tx, sightingId);
      assertEditable(sighting.status);
      if (sighting.status === 'CONFIRMED') assertOnlyEditableWhenConfirmed(changes);

      const stored = sighting.contact && openContact(this.crypto, sighting.contact);
      const before = inputOf(sighting, stored);
      const after = edited(before, changes);
      const changed = Object.keys(after).filter(
        (name) =>
          !isDeepStrictEqual(
            after[name as keyof CreateSighting],
            before[name as keyof CreateSighting],
          ),
      );
      const [photo] = sighting.photos;
      const marked = changes.sensitive !== undefined && photo?.sensitive === !changes.sensitive;

      if (changed.includes('species') && sighting.matches.length > 0) {
        throw new AppError('SPECIES_LOCKED', 409);
      }
      if (changed.includes('occurredAt')) {
        assertNotInTheFuture(after.occurredAt, sighting.publishedAt);
      }
      const { lat, lng } = after.location;
      const moved = lat !== before.location.lat || lng !== before.location.lng;
      if (moved && !(await this.geo.countryAt(tx, after.location))) {
        throw new AppError('OUTSIDE_ACTIVE_COUNTRY', 400);
      }
      // The published zone only moves with the place itself.
      const zone = moved ? publicPoint(after.location) : null;
      // A suspension covers where an anonymous sighting is moved to, as it covers
      // where one is published.
      if (zone && !sighting.authorUserId) {
        if (await this.geo.suspensionCovering(tx, zone, new Date())) {
          throw new AppError('ANONYMOUS_POSTING_SUSPENDED', 403);
        }
      }

      await tx.sighting.update({
        where: { id: sightingId },
        data: {
          ...columnsOf(after),
          ...(zone && { publicLat: zone.lat, publicLng: zone.lng }),
          ...(zone && !after.areaLabel && area && { areaLabel: area }),
        },
      });
      if (changed.includes('contact')) {
        await this.replaceContact(tx, sighting, after.contact!);
      }
      if (marked) {
        await tx.photo.updateMany({
          where: { sightingId },
          data: { sensitive: changes.sensitive },
        });
      }
      if (SCORED_FIELDS.some((field) => changed.includes(field))) {
        await this.matching.onSighting(tx, sightingId);
      }
      // Owners never see the contact through an edit.
      if (marked || changed.some((name) => name !== 'contact')) await this.tellOwners(tx, sighting);
    });
    return this.authored.get(sightingId);
  }

  /**
   * The town a sighting is moved to, when whoever moves it does not name it. Asked
   * before anything is locked, and about the published zone only.
   */
  private async areaOfMove(
    sightingId: string,
    { location, areaLabel }: UpdateSighting,
  ): Promise<string | null> {
    if (!location || areaLabel) return null;
    const { exactLat, exactLng, status } = await this.prisma.sighting.findUniqueOrThrow({
      where: { id: sightingId },
      select: { exactLat: true, exactLng: true, status: true },
    });
    const moved = location.lat !== exactLat || location.lng !== exactLng;
    if (!moved || !LIVE_STATUSES.includes(status)) return null;
    return this.geocoder.areaAt(publicPoint(location));
  }

  /** Closing again changes nothing. */
  async close(sightingId: string): Promise<AuthorSighting> {
    await this.prisma.$transaction(async (tx) => {
      const sighting = await this.lock(tx, sightingId);
      if (sighting.status === 'CLOSED' && sighting.closeCause === 'AUTHOR') return;
      assertEditable(sighting.status);

      await tx.sighting.update({
        where: { id: sightingId },
        data: { status: 'CLOSED', closedAt: new Date(), closeCause: 'AUTHOR' },
      });
      // A suggestion still waiting to be announced has nothing left to say.
      for (const { origin, endorsedBySighterAt, lostReportId, lostReport } of sighting.matches) {
        if (origin === 'SUGGESTED' && !endorsedBySighterAt && lostReport.ownerUserId) {
          await this.notifications.cancel(
            tx,
            criticalDedupeKey(lostReport.ownerUserId, lostReportId, sightingId),
          );
        }
      }
    });
    return this.authored.get(sightingId);
  }

  /**
   * "Yes, it is still with me": the sixty days start over, as many times as it is
   * asked.
   */
  async renew(sightingId: string): Promise<AuthorSighting> {
    await this.prisma.$transaction(async (tx) => {
      const sighting = await this.lock(tx, sightingId);
      if (!LIVE_STATUSES.includes(sighting.status)) {
        throw new AppError('SIGHTING_NOT_ACTIVE', 409);
      }
      // Only whoever has the animal is ever asked.
      if (!sighting.inCustody) throw new AppError('INVALID_TRANSITION', 409);
      await tx.sighting.update({
        where: { id: sightingId },
        data: { expiryAnchorAt: new Date(), custodyCheckSentAt: null },
      });
    });
    return this.authored.get(sightingId);
  }

  /** Adds or replaces the photo, which stays marked as sensitive if it was. */
  async setPhoto(
    sightingId: string,
    upload: Omit<PhotoUpload, 'sensitive'>,
  ): Promise<AuthorSighting> {
    const current = await this.prisma.sighting.findUniqueOrThrow({
      where: { id: sightingId },
      include: { photos: true },
    });
    // Nothing is decoded for a sighting that no longer takes it.
    assertEditable(current.status);
    const sensitive = current.photos[0]?.sensitive ?? false;
    const photo = await this.photos.store({ ...upload, sensitive });

    const unused = [photo.storageKey];
    try {
      await this.prisma.$transaction(async (tx) => {
        const sighting = await this.lock(tx, sightingId);
        assertEditable(sighting.status);
        // A replacement takes no more room, so a full account can still change it.
        const { authorUserId: userId, shelterId, photos } = sighting;
        if (userId && !shelterId && photos.length === 0) {
          await this.allowance.assertRoomForPhoto(tx, { userId });
        }
        unused.push(...(await this.photos.attach(tx, sightingId, photo)));
        await this.tellOwners(tx, sighting);
      });
    } finally {
      await this.photos.discard(unused);
    }
    return this.authored.get(sightingId);
  }

  async deletePhoto(sightingId: string): Promise<void> {
    const removed = await this.prisma.$transaction(async (tx) => {
      const sighting = await this.lock(tx, sightingId);
      assertEditable(sighting.status);
      const keys = await this.photos.detach(tx, sightingId);
      if (keys.length > 0) await this.tellOwners(tx, sighting);
      return keys;
    });
    await this.photos.discard(removed);
  }

  /**
   * Locks the sighting, so that no owner decides about it in the middle. The account
   * of its author is held first, the order a deletion takes them in, and what one
   * erased while this request waited is gone for it too.
   */
  private async lock(tx: Tx, sightingId: string) {
    const where = { id: sightingId };
    const { authorUserId } = await tx.sighting.findUniqueOrThrow({
      where,
      select: { authorUserId: true },
    });
    if (authorUserId) await holdActiveAccount(tx, authorUserId);

    await tx.$queryRaw`SELECT id FROM sightings WHERE id = ${sightingId}::uuid FOR UPDATE`;
    const sighting = await tx.sighting.findUniqueOrThrow({ where, include: CURRENT });
    if (sighting.anonymizedAt) throw new AppError('NOT_FOUND', 404);
    return sighting;
  }

  private async replaceContact(
    tx: Tx,
    sighting: Awaited<ReturnType<OwnSightingsService['lock']>>,
    contact: NonNullable<CreateSighting['contact']>,
  ): Promise<void> {
    const { id: sightingId, authorUserId } = sighting;
    const data = sealContact(this.crypto, sightingId, contact);
    await tx.sightingContact.upsert({
      where: { sightingId },
      create: { sightingId, ...data },
      update: data,
    });

    // The link follows the address: the old one stops opening the sighting.
    if (authorUserId || (sighting.contact?.emailDigest ?? null) === data.emailDigest) return;
    if (contact.email) {
      await this.magicLinks.issue(tx, sightingId);
    } else {
      await tx.magicLink.updateMany({
        where: { sightingId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
  }

  /** Whoever a person linked to this sighting learns that it changed. */
  private async tellOwners(
    tx: Tx,
    sighting: Awaited<ReturnType<OwnSightingsService['lock']>>,
  ): Promise<void> {
    const window = Math.floor(Date.now() / UPDATE_WINDOW_MS);
    for (const match of sighting.matches) {
      const { status, ownerUserId } = match.lostReport;
      if (status !== 'OPEN' || !ownerUserId || !keepsSightingAlive(match)) continue;
      await this.notifications.notify(tx, {
        key: 'LINKED_SIGHTING_UPDATED',
        recipient: { userId: ownerUserId },
        entity: { type: 'SIGHTING', id: sighting.id },
        occurrence: `${match.lostReportId}:${window}`,
        params: { lostReportId: match.lostReportId },
      });
    }
  }
}

function assertOnlyEditableWhenConfirmed(changes: UpdateSighting): void {
  const editable: readonly string[] = [...EDITABLE_WHEN_CONFIRMED, 'sensitive'];
  const locked = Object.keys(changes).filter((name) => !editable.includes(name));
  if (locked.length > 0) {
    throw new AppError(
      'FIELD_LOCKED_WHILE_CONFIRMED',
      409,
      locked.map((field) => ({ field, code: 'locked' })),
    );
  }
}
