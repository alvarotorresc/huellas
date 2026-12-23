// The list and the map. Both measure from the published zones, never from the real
// points: a distance to the point would give it away after a few searches.
import { distanceBand, isReportPublic, MAP_MAX_SPAN, MAP_POINT_LIMIT } from '@huellas/shared';
import type { ExploreCard, ExploreQuery, ExploreType, MapPoint, MapQuery } from '@huellas/shared';
import { Inject, Injectable } from '@nestjs/common';
import { AppError } from '../common/app-error.js';
import { madridDay } from '../common/days.js';
import { Page } from '../common/page.js';
import { GEO_QUERIES } from '../common/ports/geo-queries.port.js';
import type { GeoQueries, PublicKind, PublicPoint } from '../common/ports/geo-queries.port.js';
import { PHOTO_STORAGE } from '../common/ports/photo-storage.port.js';
import type { PhotoStorage } from '../common/ports/photo-storage.port.js';
import { codeOf, publicPhoto, zoneOf } from '../common/views/public-fields.js';
import { PrismaService } from '../database/prisma.service.js';
import type { Prisma } from '../generated/prisma/client.js';

type LostRow = Prisma.LostReportGetPayload<{ include: { shortCode: true; photos: true } }>;
type SeenRow = Prisma.SightingGetPayload<{ include: { photos: true } }>;

const KINDS: Record<ExploreType, PublicKind> = {
  lost: 'LOST',
  seen: 'SEEN',
  in_custody: 'IN_CUSTODY',
};

const card = (
  row: {
    species: ExploreCard['species'];
    colors: ExploreCard['colors'];
    breedKey: string | null;
    size: ExploreCard['size'];
    areaLabel: string | null;
    publicLat: number | null;
    publicLng: number | null;
  },
  meters: number,
) => ({
  species: row.species,
  colors: row.colors,
  breedKey: row.breedKey,
  size: row.size,
  areaLabel: row.areaLabel,
  location: zoneOf(row)!,
  distanceBand: distanceBand(meters),
});

@Injectable()
export class ExploreService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(GEO_QUERIES) private readonly geo: GeoQueries,
    @Inject(PHOTO_STORAGE) private readonly storage: PhotoStorage,
  ) {}

  async list(query: ExploreQuery): Promise<Page<ExploreCard>> {
    const { lat, lng, radiusKm, species, type, since, cursor } = query;
    const filters = {
      species,
      kind: type && KINDS[type],
      since: since ? new Date(since) : undefined,
    };
    const found = await this.geo.exploreAround(
      this.prisma,
      { lat, lng },
      radiusKm * 1000,
      filters,
      cursor,
    );

    const rows = await this.rowsOf(found.items);
    const cards = found.items.flatMap(({ id, distanceMeters }) => {
      const report = rows.reports.get(id);
      if (report) return [this.lostCard(report, distanceMeters)];
      const sighting = rows.sightings.get(id);
      return sighting ? [this.seenCard(sighting, distanceMeters)] : [];
    });
    return new Page(cards, found.nextCursor);
  }

  async map({ bbox, species, type }: MapQuery): Promise<MapPoint[]> {
    const { west, south, east, north } = bbox;
    if (east - west > MAP_MAX_SPAN.lng || north - south > MAP_MAX_SPAN.lat) {
      throw new AppError('AREA_TOO_LARGE', 400);
    }
    const points = await this.geo.publicInBbox(
      this.prisma,
      bbox,
      { species, kind: type && KINDS[type] },
      MAP_POINT_LIMIT,
    );
    const rows = await this.rowsOf(points);
    return points.flatMap(({ id, kind, lat, lng }): MapPoint[] => {
      const report = rows.reports.get(id);
      if (report) {
        return [
          { type: 'LOST', code: codeOf(report.shortCode), species: report.species, lat, lng },
        ];
      }
      const sighting = rows.sightings.get(id);
      return sighting && kind !== 'LOST'
        ? [{ type: kind, sightingId: id, species: sighting.species, lat, lng }]
        : [];
    });
  }

  /** What was found, read again and still public. */
  private async rowsOf(found: PublicPoint[]) {
    const ids = (lost: boolean) =>
      found.filter((point) => (point.kind === 'LOST') === lost).map((point) => point.id);
    const photos = { orderBy: { position: 'asc' }, take: 1 } as const;

    const [reports, sightings] = await Promise.all([
      this.prisma.lostReport.findMany({
        where: { id: { in: ids(true) }, status: 'OPEN' },
        include: { shortCode: true, photos },
      }),
      this.prisma.sighting.findMany({
        where: { id: { in: ids(false) }, status: { in: ['ACTIVE', 'CONFIRMED'] } },
        include: { photos },
      }),
    ]);
    const now = new Date();
    return {
      reports: new Map(
        reports.filter((report) => isReportPublic(report, now)).map((row) => [row.id, row]),
      ),
      sightings: new Map(sightings.map((row) => [row.id, row])),
    };
  }

  private lostCard(report: LostRow, meters: number): ExploreCard {
    const [photo] = report.photos;
    return {
      type: 'LOST',
      code: codeOf(report.shortCode),
      name: report.name,
      ...card(report, meters),
      photo: photo ? publicPhoto(photo, this.storage) : null,
      occurredAt: report.lostAt!.toISOString(),
      publishedOn: madridDay(report.publishedAt!),
    };
  }

  private seenCard(sighting: SeenRow, meters: number): ExploreCard {
    const [photo] = sighting.photos;
    return {
      type: sighting.inCustody ? 'IN_CUSTODY' : 'SEEN',
      sightingId: sighting.id,
      ...card(sighting, meters),
      photo: photo ? publicPhoto(photo, this.storage) : null,
      occurredAt: sighting.occurredAt.toISOString(),
      publishedOn: madridDay(sighting.publishedAt),
    };
  }
}
