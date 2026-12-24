// Every geographic query of the API. Values always travel as parameters: the
// fragments composed here hold only SQL written in this file.
//
// Distances are measured on the sphere, as `distanceMeters` of the shared package
// does, so that a query never leaves out a pair that the matching rules accept. And
// they are measured between published points only: nothing a query keeps, leaves
// out or orders depends on a real place, which only `countryAt` ever reads.
import {
  distanceMeters,
  FILTERS,
  limits,
  SHELTER_PIN_LIMIT,
  SIMILAR_SIGHTING,
} from '@huellas/shared';
import type { LatLng, ShelterPin } from '@huellas/shared';
import { Injectable } from '@nestjs/common';
import { AppError } from '../common/app-error.js';
import type {
  BoundingBox,
  GeoPage,
  GeoQueries,
  Nearby,
  PublicFilters,
  PublicKind,
  PublicPoint,
} from '../common/ports/geo-queries.port.js';
import type { Tx } from '../common/ports/tx.js';
import { Prisma } from '../generated/prisma/client.js';

export const PAGE_SIZE = 20;

/** Both filters of a pair allow for a typed address, which the rules settle later. */
const CANDIDATE_METERS = FILTERS.maxDistanceMeters + FILTERS.addressToleranceMeters;

const pointOf = ({ lat, lng }: LatLng) =>
  Prisma.sql`ST_SetSRID(ST_MakePoint(${lng}::float8, ${lat}::float8), 4326)::geography`;

/** Capitals and accents make no difference to somebody in a hurry. */
const ACCENTED = 'áàäâãéèëêíìïîóòöôõúùüûñç';
const PLAIN = 'aaaaaeeeeiiiiooooouuuunc';

/** Shelters whose name or address holds the words, taken as they are written. */
const holding = (text: string | undefined) => {
  if (text === undefined) return Prisma.empty;
  const words = text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  return Prisma.sql`
    AND strpos(translate(lower(s.name || ' ' || s.address), ${ACCENTED}, ${PLAIN}), ${words}) > 0`;
};

/** A sighting that others can see: its shelter, if it has one, is in order. */
const PUBLIC_SHELTER = Prisma.sql`(s.shelter_id IS NULL OR shelter_can_operate(s.shelter_id))`;

/**
 * Everything of one cell is published at the same point, so ties are common: a
 * report, which somebody is waiting on, goes before the sightings of its place.
 */
const REPORTS_FIRST = 0;
const THEN_SIGHTINGS = 1;

interface Cursor {
  distance: number;
  rank: number;
  id: string;
}

const encodeCursor = ({ distance, rank, id }: Cursor) =>
  Buffer.from(JSON.stringify([distance, rank, id])).toString('base64url');

const UUID = /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i;

function decodeCursor(cursor: string): Cursor {
  let value: unknown;
  try {
    value = JSON.parse(Buffer.from(cursor, 'base64url').toString());
  } catch {
    value = null;
  }
  const [distance, rank, id] = Array.isArray(value) ? (value as unknown[]) : [];
  const ranked = rank === REPORTS_FIRST || rank === THEN_SIGHTINGS;
  if (typeof distance !== 'number' || !ranked || typeof id !== 'string' || !UUID.test(id)) {
    throw new AppError('VALIDATION_ERROR', 400, [{ field: 'cursor', code: 'invalid' }]);
  }
  return { distance, rank, id };
}

function page<T extends { id: string; distanceMeters: number }>(
  rows: T[],
  rankOf: (row: T) => number = () => REPORTS_FIRST,
): GeoPage<T> {
  const items = rows.slice(0, PAGE_SIZE);
  const last = items.at(-1);
  return {
    items,
    nextCursor:
      rows.length > PAGE_SIZE && last
        ? encodeCursor({ distance: last.distanceMeters, rank: rankOf(last), id: last.id })
        : null,
  };
}

/**
 * Open reports and listed sightings at their public point, nearest first. Each
 * side is ordered and cut on its own, so that the spatial index does the work.
 */
function publicContent(
  center: Prisma.Sql,
  filters: PublicFilters,
  within: (alias: Prisma.Sql, rank: number) => Prisma.Sql,
  limit: number,
): Prisma.Sql {
  const { species, kind, since } = filters;
  const ofSpecies = (alias: Prisma.Sql) =>
    species ? Prisma.sql`AND ${alias}.species = ${species}::"Species"` : Prisma.empty;
  const sides: Prisma.Sql[] = [];

  if (!kind || kind === 'LOST') {
    const r = Prisma.raw('r');
    sides.push(Prisma.sql`
      SELECT r.id, 'LOST' AS kind, r.public_lat AS lat, r.public_lng AS lng,
             r.public_geo <-> ${center} AS "distanceMeters"
      FROM lost_reports r
      WHERE r.status = 'OPEN' AND r.public_geo IS NOT NULL ${ofSpecies(r)}
        ${since ? Prisma.sql`AND r.lost_at >= ${since}::timestamptz` : Prisma.empty}
        AND ${within(r, REPORTS_FIRST)}
      ORDER BY r.public_geo <-> ${center}, r.id
      LIMIT ${limit}`);
  }
  if (!kind || kind !== 'LOST') {
    const s = Prisma.raw('s');
    const custody: Partial<Record<PublicKind, Prisma.Sql>> = {
      SEEN: Prisma.sql`AND NOT s.in_custody`,
      IN_CUSTODY: Prisma.sql`AND s.in_custody`,
    };
    sides.push(Prisma.sql`
      SELECT s.id, CASE WHEN s.in_custody THEN 'IN_CUSTODY' ELSE 'SEEN' END AS kind,
             s.public_lat AS lat, s.public_lng AS lng,
             s.public_geo <-> ${center} AS "distanceMeters"
      FROM sightings s
      WHERE s.status IN ('ACTIVE', 'CONFIRMED') AND s.public_geo IS NOT NULL ${ofSpecies(s)}
        ${(kind && custody[kind]) ?? Prisma.empty}
        ${since ? Prisma.sql`AND s.occurred_at >= ${since}::timestamptz` : Prisma.empty}
        AND ${PUBLIC_SHELTER}
        AND ${within(s, THEN_SIGHTINGS)}
      ORDER BY s.public_geo <-> ${center}, s.id
      LIMIT ${limit}`);
  }

  return Prisma.sql`
    SELECT * FROM (${Prisma.join(
      sides.map((side) => Prisma.sql`(${side})`),
      ' UNION ALL ',
    )}) AS found
    ORDER BY "distanceMeters", kind <> 'LOST', id
    LIMIT ${limit}`;
}

@Injectable()
export class PostgisGeoQueries implements GeoQueries {
  async countryAt(tx: Tx, point: LatLng): Promise<string | null> {
    const [found] = await tx.$queryRaw<{ code: string }[]>`
      SELECT code FROM country_areas
      WHERE active AND ST_Covers(area::geometry, ${pointOf(point)}::geometry)
      LIMIT 1`;
    return found?.code ?? null;
  }

  /**
   * Open reports that a sighting could belong to: same species, close enough and
   * lost before it was seen, or with the same chip wherever and whenever.
   */
  reportsNear(tx: Tx, sightingId: string): Promise<Nearby[]> {
    const eligible = Prisma.sql`
      r.status = 'OPEN' AND r.species = s.species
      AND r.owner_user_id IS DISTINCT FROM s.author_user_id`;
    const sighting = Prisma.sql`
      sightings s JOIN lost_reports r ON ${eligible}
      AND s.id = ${sightingId}::uuid AND s.status = 'ACTIVE'`;

    return tx.$queryRaw<Nearby[]>`
      SELECT id, "distanceMeters" FROM (
        SELECT r.id, ST_Distance(r.public_geo, s.public_geo, false) AS "distanceMeters"
        FROM ${sighting}
          AND ST_DWithin(r.public_geo, s.public_geo, ${CANDIDATE_METERS}::float8, false)
          AND s.occurred_at >= r.lost_at - make_interval(hours => ${FILTERS.beforeLossHours}::int)
        UNION
        SELECT r.id, ST_Distance(r.public_geo, s.public_geo, false)
        FROM ${sighting}
          AND r.chip_number = s.chip_number
        WHERE r.public_geo IS NOT NULL AND s.public_geo IS NOT NULL
      ) AS candidates
      ORDER BY "distanceMeters", id`;
  }

  /** The same, from the side of a report, which may still be a draft. */
  sightingsNear(tx: Tx, lostReportId: string): Promise<Nearby[]> {
    const eligible = Prisma.sql`
      s.status = 'ACTIVE' AND s.species = r.species
      AND s.author_user_id IS DISTINCT FROM r.owner_user_id
      AND ${PUBLIC_SHELTER}`;
    const report = Prisma.sql`
      lost_reports r JOIN sightings s ON ${eligible}
      AND r.id = ${lostReportId}::uuid AND r.status IN ('DRAFT', 'OPEN')`;

    return tx.$queryRaw<Nearby[]>`
      SELECT id, "distanceMeters" FROM (
        SELECT s.id, ST_Distance(s.public_geo, r.public_geo, false) AS "distanceMeters"
        FROM ${report}
          AND ST_DWithin(s.public_geo, r.public_geo, ${CANDIDATE_METERS}::float8, false)
          AND s.occurred_at >= r.lost_at - make_interval(hours => ${FILTERS.beforeLossHours}::int)
        UNION
        SELECT s.id, ST_Distance(s.public_geo, r.public_geo, false)
        FROM ${report}
          AND s.chip_number = r.chip_number
        WHERE r.public_geo IS NOT NULL AND r.lost_at IS NOT NULL AND s.public_geo IS NOT NULL
      ) AS candidates
      ORDER BY "distanceMeters", id`;
  }

  /** Other sightings that may show the animal of this one. */
  similarSightings(tx: Tx, sightingId: string): Promise<Nearby[]> {
    return tx.$queryRaw<Nearby[]>`
      SELECT s.id, ST_Distance(s.public_geo, seen.public_geo, false) AS "distanceMeters"
      FROM sightings seen JOIN sightings s
        ON s.status = 'ACTIVE' AND s.species = seen.species AND s.id <> seen.id
        AND ST_DWithin(s.public_geo, seen.public_geo,
                       ${SIMILAR_SIGHTING.maxDistanceMeters}::float8, false)
        AND s.occurred_at BETWEEN
          seen.occurred_at - make_interval(hours => ${SIMILAR_SIGHTING.maxHoursApart}::int)
          AND seen.occurred_at + make_interval(hours => ${SIMILAR_SIGHTING.maxHoursApart}::int)
        AND ${PUBLIC_SHELTER}
      WHERE seen.id = ${sightingId}::uuid
      ORDER BY "distanceMeters", s.id`;
  }

  async exploreAround(
    tx: Tx,
    center: LatLng,
    radiusMeters: number,
    filters: PublicFilters,
    cursor?: string,
  ): Promise<GeoPage<PublicPoint & { distanceMeters: number }>> {
    const from = pointOf(center);
    const after = cursor === undefined ? undefined : decodeCursor(cursor);
    const within = (alias: Prisma.Sql, rank: number) => Prisma.sql`
      ST_DWithin(${alias}.public_geo, ${from}, ${radiusMeters}::float8, false)
      ${
        after
          ? Prisma.sql`AND (${alias}.public_geo <-> ${from}, ${rank}::int, ${alias}.id)
                           > (${after.distance}::float8, ${after.rank}::int, ${after.id}::uuid)`
          : Prisma.empty
      }`;

    const rows = await tx.$queryRaw<(PublicPoint & { distanceMeters: number })[]>(
      publicContent(from, filters, within, PAGE_SIZE + 1),
    );
    return page(rows, (row) => (row.kind === 'LOST' ? REPORTS_FIRST : THEN_SIGHTINGS));
  }

  /** Points inside a map view, those nearest to its middle first. */
  async publicInBbox(
    tx: Tx,
    bbox: BoundingBox,
    filters: PublicFilters,
    limit: number,
  ): Promise<PublicPoint[]> {
    const { south, west, north, east } = bbox;
    const middle = { lat: (south + north) / 2, lng: (west + east) / 2 };
    // The index searches the circle around the view; the bounds then cut it.
    const reach = Math.max(
      ...[south, north].flatMap((lat) =>
        [west, east].map((lng) => distanceMeters(middle, { lat, lng })),
      ),
    );
    const from = pointOf(middle);
    const within = (alias: Prisma.Sql) => Prisma.sql`
      ST_DWithin(${alias}.public_geo, ${from}, ${reach + 1}::float8, false)
      AND ${alias}.public_lat BETWEEN ${south}::float8 AND ${north}::float8
      AND ${alias}.public_lng BETWEEN ${west}::float8 AND ${east}::float8`;

    const rows = await tx.$queryRaw<(PublicPoint & { distanceMeters: number })[]>(
      publicContent(from, filters, within, limit),
    );
    return rows.map(({ id, kind, lat, lng }) => ({ id, kind, lat, lng }));
  }

  zonesContaining(
    tx: Tx,
    point: LatLng,
    kind: 'REPORT' | 'SIGHTING',
  ): Promise<{ zoneId: string; userId: string; distanceMeters: number }[]> {
    const wanted =
      kind === 'REPORT' ? Prisma.sql`z.notify_reports` : Prisma.sql`z.notify_sightings`;
    const here = pointOf(point);

    // The index needs a fixed radius: the widest a zone can be narrows the search.
    return tx.$queryRaw`
      SELECT z.id AS "zoneId", z.user_id AS "userId",
             ST_Distance(z.geo, ${here}, false) AS "distanceMeters"
      FROM alert_zones z JOIN users u ON u.id = z.user_id AND u.status = 'ACTIVE'
      WHERE z.status = 'ACTIVE' AND ${wanted}
        AND ST_DWithin(z.geo, ${here}, ${limits.alertZoneRadiusMeters.max}::float8, false)
        AND ST_DWithin(z.geo, ${here}, z.radius_meters, false)
      ORDER BY "distanceMeters", z.id`;
  }

  async suspensionCovering(tx: Tx, point: LatLng, at: Date): Promise<string | null> {
    const [found] = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM anonymous_posting_suspensions
      WHERE status = 'ACTIVE'
        AND starts_at <= ${at}::timestamptz AND (ends_at IS NULL OR ends_at > ${at}::timestamptz)
        AND (scope = 'GLOBAL' OR ST_DWithin(geo, ${pointOf(point)}, radius_meters, false))
      ORDER BY scope, starts_at, id
      LIMIT 1`;
    return found?.id ?? null;
  }

  async sheltersByDistance(
    tx: Tx,
    point: LatLng,
    cursor?: string,
    text?: string,
  ): Promise<GeoPage<Nearby>> {
    const from = pointOf(point);
    const after = cursor === undefined ? undefined : decodeCursor(cursor);
    const rows = await tx.$queryRaw<Nearby[]>`
      SELECT s.id, s.geo <-> ${from} AS "distanceMeters"
      FROM shelters s
      WHERE shelter_can_operate(s.id) ${holding(text)}
        ${
          after
            ? Prisma.sql`AND (s.geo <-> ${from}, s.id)
                             > (${after.distance}::float8, ${after.id}::uuid)`
            : Prisma.empty
        }
      ORDER BY s.geo <-> ${from}, s.id
      LIMIT ${PAGE_SIZE + 1}`;
    return page(rows);
  }

  async shelterPins(tx: Tx, text?: string): Promise<ShelterPin[]> {
    const rows = await tx.$queryRaw<{ id: string; name: string; lat: number; lng: number }[]>`
      SELECT s.id, s.name, s.lat, s.lng FROM shelters s
      WHERE shelter_can_operate(s.id) ${holding(text)}
      ORDER BY s.name, s.id
      LIMIT ${SHELTER_PIN_LIMIT}`;
    return rows.map(({ id, name, lat, lng }) => ({ id, name, location: { lat, lng } }));
  }
}
