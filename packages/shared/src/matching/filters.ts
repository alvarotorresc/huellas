import { distanceMeters } from '../geo/distance.js';
import { FILTERS } from './constants.js';
import type { Event, FilterFailure, ScoreResult, Subject, Traits } from './types.js';

const HOUR_MS = 60 * 60 * 1000;

/** Distance used by the rules, which allows for points typed as an address. */
export function matchDistance(report: Event, sighting: Event): number {
  const tolerance = report.fromAddress || sighting.fromAddress ? FILTERS.addressToleranceMeters : 0;
  return distanceMeters(report.point, sighting.point) + tolerance;
}

const normaliseChip = (chip: string | null) => chip?.replace(/[^0-9a-z]/gi, '').toUpperCase() ?? '';

/** The same number on a dog and on a cat is a reading error, not a match. */
export function compareChips(report: Traits, sighting: Traits): ScoreResult['chip'] {
  const a = normaliseChip(report.chipNumber);
  const b = normaliseChip(sighting.chipNumber);
  if (!a || !b || report.species !== sighting.species) return null;
  return a === b ? 'SAME' : 'DIFFERENT';
}

/**
 * What rules a pair out before scoring it. The same chip overrides time and
 * distance, because it means that someone moved the animal.
 */
export function hardFilters(report: Subject, sighting: Subject): FilterFailure[] {
  const failures: FilterFailure[] = [];
  if (report.species !== sighting.species) failures.push('SPECIES');
  if (compareChips(report, sighting) === 'SAME') return failures;

  const earliest = report.at.getTime() - FILTERS.beforeLossHours * HOUR_MS;
  if (sighting.at.getTime() < earliest) failures.push('BEFORE_LOSS');
  if (matchDistance(report, sighting) > FILTERS.maxDistanceMeters) failures.push('TOO_FAR');
  return failures;
}
