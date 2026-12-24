import { distanceMeters } from '../geo/distance.js';
import { SIMILAR_SIGHTING } from './constants.js';
import type { Candidate, Subject } from './types.js';

const HOUR_MS = 60 * 60 * 1000;

/**
 * Orders the lists an owner or a finder reads: the same chip, then the score,
 * then whoever has the animal, then the latest and the nearest, then by identifier.
 */
export function compareCandidates(a: Candidate, b: Candidate): number {
  return (
    Number(b.result.chip === 'SAME') - Number(a.result.chip === 'SAME') ||
    (b.result.score ?? -1) - (a.result.score ?? -1) ||
    Number(b.inCustody) - Number(a.inCustody) ||
    b.occurredAt.getTime() - a.occurredAt.getTime() ||
    a.distanceMeters - b.distanceMeters ||
    a.id.localeCompare(b.id)
  );
}

/**
 * Whether another sighting is worth showing next to a confirmed one. There is no
 * score between two sightings: both usually say too little for it to mean much.
 */
export function isSimilarSighting(confirmed: Subject, other: Subject): boolean {
  const hoursApart = Math.abs(confirmed.at.getTime() - other.at.getTime()) / HOUR_MS;

  return (
    confirmed.species === other.species &&
    distanceMeters(confirmed.point, other.point) <= SIMILAR_SIGHTING.maxDistanceMeters &&
    hoursApart <= SIMILAR_SIGHTING.maxHoursApart
  );
}
