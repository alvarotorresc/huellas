import { METERS_PER_DEGREE } from '../geo/distance.js';
import type { LatLng } from '../geo/distance.js';
import type { Subject } from './types.js';

export const HOME: LatLng = { lat: 37.3851, lng: -6.0022 };

/** A point the given distance due north, so that the distance is exact. */
export const north = (meters: number, from: LatLng = HOME): LatLng => ({
  lat: from.lat + meters / METERS_PER_DEGREE,
  lng: from.lng,
});

export const LOST_AT = new Date('2026-03-10T18:30:00Z');

export const hoursAfter = (hours: number, from: Date = LOST_AT) =>
  new Date(from.getTime() + hours * 60 * 60 * 1000);

/** A dog about which nothing but the time and the place is known. */
export function subject(overrides: Partial<Subject> = {}): Subject {
  return {
    species: 'DOG',
    colors: [],
    size: null,
    sex: null,
    coatLength: null,
    breedKey: null,
    collar: null,
    collarColor: null,
    marks: [],
    noMarksSeen: false,
    chipNumber: null,
    at: LOST_AT,
    point: HOME,
    fromAddress: false,
    ...overrides,
  };
}
