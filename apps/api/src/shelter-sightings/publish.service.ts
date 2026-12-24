// A member publishes an animal the shelter took in, one after another: nothing
// about the shelter is typed again, and no captcha nor contact is asked for.
import { createHash } from 'node:crypto';
import { publicPoint } from '@huellas/shared';
import type { ShelterSightingData } from '@huellas/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { PinoLogger } from 'nestjs-pino';
import { takeAllowance } from '../common/allowance.js';
import { AppError } from '../common/app-error.js';
import { GEO_QUERIES } from '../common/ports/geo-queries.port.js';
import type { GeoQueries } from '../common/ports/geo-queries.port.js';
import { MATCHING_PORT } from '../common/ports/matching.port.js';
import type { MatchingPort } from '../common/ports/matching.port.js';
import type { Tx } from '../common/ports/tx.js';
import { PrismaService } from '../database/prisma.service.js';
import { IdempotencyService } from '../idempotency/index.js';
import { LIMITS, RateLimitService } from '../rate-limit/index.js';
import { ShelterAccess } from '../shelters/shelter-access.js';
import { columnsOf } from '../sightings/sighting-columns.js';
import { GEOCODER } from '../public/geocoder.js';
import type { Geocoder } from '../public/geocoder.js';
import { SightingPhotos } from '../sightings/sighting-photos.js';
import type { PhotoUpload, StoredPhoto } from '../sightings/sighting-photos.js';
import { assertNotInTheFuture } from '../sightings/sighting-rules.js';

export interface ShelterPublication {
  userId: string;
  shelterId: string;
  request: Request;
  idempotencyKey: string;
  data: ShelterSightingData;
  upload?: PhotoUpload;
}

@Injectable()
export class PublishShelterSightingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly idempotency: IdempotencyService,
    private readonly limits: RateLimitService,
    private readonly access: ShelterAccess,
    private readonly photos: SightingPhotos,
    private readonly logger: PinoLogger,
    @Inject(GEO_QUERIES) private readonly geo: GeoQueries,
    @Inject(MATCHING_PORT) private readonly matching: MatchingPort,
    @Inject(GEOCODER) private readonly geocoder: Geocoder,
  ) {}

  /** Returns the identifier of the sighting. Sending it again creates nothing. */
  async publish(publication: ShelterPublication): Promise<string> {
    const { userId, shelterId, request, idempotencyKey: key, data, upload } = publication;
    const scope = `POST /shelters/${shelterId}/sightings:${userId}`;
    const body = { data, photo: upload && createHash('sha256').update(upload.file).digest('hex') };
    await this.access.operatingMember(this.prisma, userId, shelterId);
    const published = await this.prisma.idempotencyKey.count({
      where: { scope, key, resourceId: { not: null }, expiresAt: { gt: new Date() } },
    });

    let spent: bigint[] = [];
    let photo: StoredPhoto | undefined;
    let area: string | null = null;
    try {
      if (!published) {
        assertNotInTheFuture(data.occurredAt);
        if (!(await this.geo.countryAt(this.prisma, data.location))) {
          throw new AppError('OUTSIDE_ACTIVE_COUNTRY', 400);
        }
        spent = await takeAllowance(this.limits, this.logger, request, [
          { rule: LIMITS.sightingPerShelterAccount, subject: userId },
        ]);
        photo = upload && (await this.photos.store(upload));
        // Held at the shelter it comes with no town to name in lists and messages.
        // Only the published zone is asked about, as when a loss is published.
        if (!data.areaLabel) area = await this.geocoder.areaAt(publicPoint(data.location));
      }
      const { resourceId } = await this.idempotency.once({ scope, key, body }, async (tx) => {
        await this.access.lockOperating(tx, userId, shelterId);
        return this.insert(tx, publication, photo, area);
      });
      return resourceId;
    } catch (error) {
      if (!(error instanceof AppError) || error.status >= 500) {
        await this.limits.forget({ ids: spent });
      }
      throw error;
    } finally {
      // Removes the files only if no row came to use them.
      if (photo) await this.photos.discard([photo.storageKey]);
    }
  }

  private async insert(
    tx: Tx,
    { userId, shelterId, data }: ShelterPublication,
    photo: StoredPhoto | undefined,
    area: string | null,
  ): Promise<string> {
    const zone = publicPoint(data.location);
    const { id } = await tx.sighting.create({
      data: {
        ...columnsOf({ ...data, inCustody: true, currentLocation: 'SHELTER' }),
        ...(!data.areaLabel && area && { areaLabel: area }),
        authorUserId: userId,
        shelterId,
        publicLat: zone.lat,
        publicLng: zone.lng,
      },
      select: { id: true },
    });
    if (photo) await this.photos.attach(tx, id, photo);
    await this.matching.onSighting(tx, id);
    return id;
  }
}
