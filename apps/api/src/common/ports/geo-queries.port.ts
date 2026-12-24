import type { LatLng, ShelterPin } from '@huellas/shared';
import type { Species } from '../../generated/prisma/client.js';
import type { Tx } from './tx.js';

export const GEO_QUERIES = Symbol('GeoQueries');

export interface BoundingBox {
  south: number;
  west: number;
  north: number;
  east: number;
}

export interface Nearby {
  id: string;
  distanceMeters: number;
}

export interface GeoPage<T> {
  items: T[];
  nextCursor: string | null;
}

export type PublicKind = 'LOST' | 'SEEN' | 'IN_CUSTODY';

export interface PublicFilters {
  species?: Species;
  kind?: PublicKind;
  since?: Date;
}

/** A report or a sighting at its public point, never at the exact one. */
export interface PublicPoint extends LatLng {
  id: string;
  kind: PublicKind;
}

/**
 * Every geographic query, written in SQL in one module. Each takes the caller's
 * transaction.
 */
export interface GeoQueries {
  /** Country code of the active country that contains the point. */
  countryAt(tx: Tx, point: LatLng): Promise<string | null>;
  reportsNear(tx: Tx, sightingId: string): Promise<Nearby[]>;
  sightingsNear(tx: Tx, lostReportId: string): Promise<Nearby[]>;
  similarSightings(tx: Tx, sightingId: string): Promise<Nearby[]>;
  exploreAround(
    tx: Tx,
    center: LatLng,
    radiusMeters: number,
    filters: PublicFilters,
    cursor?: string,
  ): Promise<GeoPage<PublicPoint & { distanceMeters: number }>>;
  publicInBbox(
    tx: Tx,
    bbox: BoundingBox,
    filters: PublicFilters,
    limit: number,
  ): Promise<PublicPoint[]>;
  zonesContaining(
    tx: Tx,
    point: LatLng,
    kind: 'REPORT' | 'SIGHTING',
  ): Promise<{ zoneId: string; userId: string; distanceMeters: number }[]>;
  /** Identifier of the suspension of anonymous posting that covers the point. */
  suspensionCovering(tx: Tx, point: LatLng, at: Date): Promise<string | null>;
  sheltersByDistance(
    tx: Tx,
    point: LatLng,
    cursor?: string,
    text?: string,
  ): Promise<GeoPage<Nearby>>;
  /** Every public shelter, or those holding the words in their name or address. */
  shelterPins(tx: Tx, text?: string): Promise<ShelterPin[]>;
}
