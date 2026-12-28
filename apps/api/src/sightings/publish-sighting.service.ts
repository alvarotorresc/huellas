// Publishing a sighting, with or without an account. Whoever writes may be in the
// street with a bad connection, so sending the same request again answers with the
// same sighting and costs no new captcha nor allowance. What was said about the
// reports is kept and repeated, never worked out again: somebody could move the
// sighting and keep asking to learn where an owner lives. Nor does a repetition
// open a new session: it gets the first one, which ends an hour after publishing.
import { createHash } from 'node:crypto';
import {
  appConfig,
  compareCandidates,
  distanceMeters,
  parseCode,
  publicPoint,
  THRESHOLDS,
} from '@levy/shared';
import type { AuthorSighting, CreatedSighting, CreateSighting, ScoreResult } from '@levy/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { PinoLogger } from 'nestjs-pino';
import { CaptchaService } from '../captcha/index.js';
import { takeAllowance } from '../common/allowance.js';
import { AppError } from '../common/app-error.js';
import { fromConstraintViolation } from '../common/constraint-errors.js';
import { holdActiveAccount } from '../common/held-account.js';
import { CONTACT_CRYPTO } from '../common/ports/contact-crypto.port.js';
import type { ContactCrypto } from '../common/ports/contact-crypto.port.js';
import { GEO_QUERIES } from '../common/ports/geo-queries.port.js';
import type { GeoQueries } from '../common/ports/geo-queries.port.js';
import { MATCH_PORT } from '../common/ports/match.port.js';
import type { MatchPort } from '../common/ports/match.port.js';
import { MATCHING_PORT } from '../common/ports/matching.port.js';
import type { MatchingPort } from '../common/ports/matching.port.js';
import type { Tx } from '../common/ports/tx.js';
import { PHOTO_STORAGE } from '../common/ports/photo-storage.port.js';
import type { PhotoStorage } from '../common/ports/photo-storage.port.js';
import { openPublicReport, PUBLIC_REPORT } from '../common/views/public-report.js';
import { StorageAllowance } from '../common/storage-allowance.js';
import { PrismaService } from '../database/prisma.service.js';
import type { Sighting } from '../generated/prisma/client.js';
import { IdempotencyService } from '../idempotency/index.js';
import type { Keep } from '../idempotency/index.js';
import { GEOCODER } from '../public/geocoder.js';
import type { Geocoder } from '../public/geocoder.js';
import { LIMITS, RateLimitService } from '../rate-limit/index.js';
import { AuthorSightings } from './author-sightings.js';
import { judgeBornLink } from './born-link.js';
import type { NotLinkedReason } from './born-link.js';
import { MagicLinksService } from './magic-links.service.js';
import { columnsOf } from './sighting-columns.js';
import { sealContact } from './sighting-contact.js';
import { SightingPhotos } from './sighting-photos.js';
import type { PhotoUpload, StoredPhoto } from './sighting-photos.js';
import { assertNotInTheFuture } from './sighting-rules.js';
import { SIGHTING_SESSION_SECONDS, SightingTokens } from './sighting-tokens.js';

/** What a match stores of its score besides the number. */
type StoredExplanation = ScoreResult['explanation'] & { chip: ScoreResult['chip'] };

/** What publishing said about the reports, kept to say it again. */
type Outcome = {
  bornLinked: boolean;
  notLinkedReason?: NotLinkedReason;
  /** "Is it any of these?", without the reports themselves, which are read again. */
  candidates: (Pick<CreatedSighting['candidates'][number], 'score' | 'explanation'> & {
    reportId: string;
  })[];
};

/** How many captchas waiting for their retry are remembered. */
const MAX_REMEMBERED = 1000;

/** Whether a failure is not the fault of whoever asked. */
const isOurs = (error: unknown) =>
  error instanceof AppError ? error.status >= 500 : !fromConstraintViolation(error);

export interface Publication {
  /** `null` for whoever publishes without an account. */
  userId: string | null;
  request: Request;
  idempotencyKey: string;
  data: CreateSighting;
  upload?: PhotoUpload;
}

@Injectable()
export class PublishSightingService {
  /** Keys being published right now. There is one API process. */
  private readonly inFlight = new Set<string>();
  /**
   * Requests whose captcha was accepted and that are not done, by key, with what
   * they asked for. After a failure of ours, their retry is not asked for another.
   */
  private readonly solved = new Map<string, string>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly idempotency: IdempotencyService,
    private readonly captcha: CaptchaService,
    private readonly limits: RateLimitService,
    private readonly photos: SightingPhotos,
    private readonly storageAllowance: StorageAllowance,
    private readonly authored: AuthorSightings,
    private readonly magicLinks: MagicLinksService,
    private readonly tokens: SightingTokens,
    @Inject(CONTACT_CRYPTO) private readonly crypto: ContactCrypto,
    @Inject(GEO_QUERIES) private readonly geo: GeoQueries,
    @Inject(MATCHING_PORT) private readonly matching: MatchingPort,
    @Inject(MATCH_PORT) private readonly matches: MatchPort,
    @Inject(PHOTO_STORAGE) private readonly storage: PhotoStorage,
    @Inject(GEOCODER) private readonly geocoder: Geocoder,
    private readonly logger: PinoLogger,
  ) {}

  async publish(publication: Publication): Promise<CreatedSighting> {
    const scope = `POST /sightings:${publication.userId ?? 'anonymous'}`;
    const flight = `${scope}:${publication.idempotencyKey}`;
    if (this.inFlight.has(flight)) throw new AppError('REQUEST_IN_PROGRESS', 409);

    this.inFlight.add(flight);
    try {
      const { resourceId, outcome } = await this.createOnce(scope, flight, publication);
      return await this.answer(resourceId, outcome, publication.userId);
    } finally {
      this.inFlight.delete(flight);
    }
  }

  private async createOnce(scope: string, flight: string, publication: Publication) {
    const { idempotencyKey: key, data, upload, userId } = publication;
    // A retry may carry a freshly solved captcha: it is still the same request.
    const body = {
      data: { ...data, captcha: undefined },
      photo: upload && createHash('sha256').update(upload.file).digest('hex'),
    };
    const published = await this.prisma.idempotencyKey.count({
      where: { scope, key, resourceId: { not: null }, expiresAt: { gt: new Date() } },
    });

    const asked = JSON.stringify(body);
    let spent: bigint[] = [];
    let photo: StoredPhoto | undefined;
    let area: string | null = null;
    try {
      if (!published) {
        spent = await this.admit(publication, flight, asked);
        photo = upload && (await this.photos.store(upload));
        // Marked on the map or placed by the phone, it has no town to tell the owner.
        // Only the published zone is asked about, never the place.
        if (!data.areaLabel) area = await this.geocoder.areaAt(publicPoint(data.location));
      }
      const done = await this.idempotency.once({ scope, key, body }, (tx, keep) => {
        // Only reached by a request that went through the checks above.
        if (published) throw new AppError('IDEMPOTENCY_KEY_REUSED', 409);
        return this.insert(tx, keep, userId, data, photo, area);
      });
      this.solved.delete(flight);
      return done;
    } catch (error) {
      // Neither the allowance nor the captcha is spent by a failure of ours.
      if (isOurs(error)) await this.limits.forget({ ids: spent });
      // A refusal of another request under the same key takes nothing from this one.
      else if (this.solved.get(flight) === asked) this.solved.delete(flight);
      throw error;
    } finally {
      // Removes the files only if no row came to use them.
      if (photo) await this.photos.discard([photo.storageKey]);
    }
  }

  /**
   * What has to be true before anything is written, cheapest first. Returns what it
   * spent of the daily or hourly allowance.
   */
  private async admit(
    { userId, request, data, upload }: Publication,
    flight: string,
    asked: string,
  ): Promise<bigint[]> {
    assertNotInTheFuture(data.occurredAt);
    if (!(await this.geo.countryAt(this.prisma, data.location))) {
      throw new AppError('OUTSIDE_ACTIVE_COUNTRY', 400);
    }
    if (userId) {
      // Only the photo is refused: the same sighting without it always goes.
      if (upload) await this.storageAllowance.assertRoomForPhoto(this.prisma, { userId });
      return takeAllowance(this.limits, this.logger, request, [
        { rule: LIMITS.sightingPerAccount, subject: userId },
      ]);
    }
    const zone = publicPoint(data.location);
    if (await this.geo.suspensionCovering(this.prisma, zone, new Date())) {
      throw new AppError('ANONYMOUS_POSTING_SUSPENDED', 403);
    }
    await this.assertCaptcha(flight, asked, data.captcha);
    return takeAllowance(this.limits, this.logger, request, [
      ...this.limits.forOrigin(request, LIMITS.anonymousSightingPerHour),
      ...this.limits.forOrigin(request, LIMITS.anonymousSightingPerDay),
    ]);
  }

  private async assertCaptcha(flight: string, asked: string, captcha?: string): Promise<void> {
    if (this.solved.get(flight) === asked) return;
    await this.captcha.assert(captcha);
    this.solved.set(flight, asked);
    // The oldest goes first, so that the memory it takes is bounded.
    if (this.solved.size > MAX_REMEMBERED) this.solved.delete(this.solved.keys().next().value!);
  }

  private async insert(
    tx: Tx,
    keep: Keep,
    userId: string | null,
    data: CreateSighting,
    photo: StoredPhoto | undefined,
    area: string | null,
  ): Promise<string> {
    if (userId) await holdActiveAccount(tx, userId);
    // The contact is encrypted for its row, so the identifier comes first.
    const [{ id }] = await tx.$queryRaw<[{ id: string }]>`SELECT uuidv7()::text AS id`;
    const zone = publicPoint(data.location);

    const sighting = await tx.sighting.create({
      data: {
        ...columnsOf(data),
        ...(!data.areaLabel && area && { areaLabel: area }),
        id,
        authorUserId: userId,
        publicLat: zone.lat,
        publicLng: zone.lng,
      },
    });
    if (data.contact) {
      await tx.sightingContact.create({
        data: { sightingId: id, ...sealContact(this.crypto, id, data.contact) },
      });
    }
    if (photo) await this.photos.attach(tx, id, photo);

    // Before the matching, so that the pair is announced as linked by a person.
    const link = data.fromReportCode
      ? await this.linkFromPage(tx, sighting, data.fromReportCode)
      : { bornLinked: false };
    await this.matching.onSighting(tx, id);
    // Whoever came from the page of a report already said which one it is.
    keep({ ...link, candidates: link.bornLinked ? [] : await this.candidates(tx, sighting) });

    // With an account the sighting is edited from it, and needs no link.
    if (!userId && data.contact?.email) await this.magicLinks.issue(tx, id);
    return id;
  }

  private async linkFromPage(
    tx: Tx,
    sighting: Sighting,
    code: string,
  ): Promise<Pick<Outcome, 'bornLinked' | 'notLinkedReason'>> {
    const report = await this.openReport(tx, code);
    // A report of their own is never linked, and a closed one takes no sightings.
    if (!report || report.ownerUserId === sighting.authorUserId) return { bornLinked: false };

    const { result, notLinkedReason } = judgeBornLink(report, sighting);
    if (notLinkedReason) return { bornLinked: false, notLinkedReason };

    const { chip, score, pointsInPlay, explanation } = result;
    await tx.match.create({
      data: {
        sightingId: sighting.id,
        lostReportId: report.id,
        origin: 'LINKED_FROM_PUBLIC_PAGE',
        score,
        pointsInPlay,
        explanation: { ...explanation, chip },
      },
    });
    await this.matches.endorse(tx, sighting.id, [report.id]);
    return { bornLinked: true };
  }

  /** The open report with this code, as typed or as written on a poster. */
  private async openReport(tx: Tx, input: string) {
    const code = parseCode(input, appConfig.codePrefix);
    if (!code) return null;
    return tx.lostReport.findFirst({
      where: { status: 'OPEN', anonymizedAt: null, shortCode: { code } },
    });
  }

  private async answer(
    id: string,
    stored: unknown,
    userId: string | null,
  ): Promise<CreatedSighting> {
    const { bornLinked, notLinkedReason, candidates } = stored as Outcome;
    const sighting = await this.authored.get(id);
    const publishedAt = Date.parse(sighting.publishedAt);
    const sessionOver = Date.now() >= publishedAt + SIGHTING_SESSION_SECONDS * 1000;

    return {
      sighting: !userId && sessionOver ? withoutPrivateData(sighting) : sighting,
      sightingToken: this.tokens.session(id, null, publishedAt),
      candidates: await this.stillOpen(candidates),
      bornLinked,
      ...(notLinkedReason && { notLinkedReason }),
    };
  }

  /** The candidates whose report is still open, as it reads now. */
  private async stillOpen(candidates: Outcome['candidates']) {
    const reports = await this.prisma.lostReport.findMany({
      where: {
        id: { in: candidates.map((candidate) => candidate.reportId) },
        status: 'OPEN',
        anonymizedAt: null,
      },
      include: PUBLIC_REPORT,
    });
    return candidates.flatMap(({ reportId, score, explanation }) => {
      const report = reports.find(({ id }) => id === reportId);
      return report ? [{ report: openPublicReport(report, this.storage), score, explanation }] : [];
    });
  }

  /** "Is it any of these?": what the matching suggests and nobody has linked yet. */
  private async candidates(tx: Tx, sighting: Sighting): Promise<Outcome['candidates']> {
    const matches = await tx.match.findMany({
      where: {
        sightingId: sighting.id,
        status: 'PENDING',
        origin: 'SUGGESTED',
        endorsedBySighterAt: null,
        // What can be linked: a different chip is listed for owners even below this.
        score: { gte: THRESHOLDS.suggest },
        lostReport: { status: 'OPEN', anonymizedAt: null },
      },
      include: { lostReport: true },
    });
    const seenAt = { lat: sighting.publicLat!, lng: sighting.publicLng! };

    return matches
      .map((match) => {
        // The rules also keep the chip verdict, which orders the list but is not shown.
        const { chip, ...explanation } = match.explanation as unknown as StoredExplanation;
        return {
          reportId: match.lostReportId,
          score: match.score,
          explanation,
          order: {
            id: match.lostReportId,
            result: { score: match.score, chip, explanation, pointsInPlay: 0 },
            inCustody: sighting.inCustody,
            occurredAt: sighting.occurredAt,
            distanceMeters: distanceMeters(seenAt, {
              lat: match.lostReport.publicLat!,
              lng: match.lostReport.publicLng!,
            }),
          },
        };
      })
      .sort((a, b) => compareCandidates(a.order, b.order))
      .slice(0, THRESHOLDS.finderList)
      .map(({ reportId, score, explanation }) => ({ reportId, score, explanation }));
  }
}

/** What anybody repeating an anonymous publication gets once its session is over. */
function withoutPrivateData(sighting: AuthorSighting): AuthorSighting {
  return { ...sighting, contact: null, exactLocation: null, chipNumber: null };
}
