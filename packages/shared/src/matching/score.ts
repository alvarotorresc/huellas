import { distanceBand, timeBand } from '../geo/bands.js';
import { compareAttributes } from './attributes.js';
import {
  COVERAGE_CAPS,
  DIFFERENT_CHIP_FACTOR,
  DISTANCE_FACTORS,
  MINIMAL_MAX_DISTANCE_METERS,
  MINIMAL_SCORE,
  THRESHOLDS,
  TIME_FACTORS,
  WEIGHTS,
} from './constants.js';
import { compareChips, hardFilters, matchDistance } from './filters.js';
import type { FilterFailure, ScoreResult, Subject } from './types.js';

export function scoreMatch(report: Subject, sighting: Subject): ScoreResult {
  const chip = compareChips(report, sighting);
  const distance = matchDistance(report, sighting);
  const bands = {
    distanceBand: distanceBand(distance),
    timeBand: timeBand(report.at, sighting.at),
  };
  const nothingCompared = { minimal: false, matched: [], partial: [], mismatched: [], ...bands };

  if (hardFilters(report, sighting).length > 0) {
    return { score: null, pointsInPlay: 0, chip, explanation: nothingCompared };
  }
  if (chip === 'SAME') {
    return { score: 100, pointsInPlay: 0, chip, explanation: nothingCompared };
  }

  const comparisons = compareAttributes(report, sighting);
  const pointsInPlay = comparisons.reduce((sum, { attribute }) => sum + WEIGHTS[attribute], 0);
  const earned = comparisons.reduce(
    (sum, { attribute, credit }) => sum + WEIGHTS[attribute] * credit,
    0,
  );
  const coverage = COVERAGE_CAPS.find(({ minPoints }) => pointsInPlay >= minPoints);

  let score: number | null = null;
  if (coverage) {
    const attributes = (earned / pointsInPlay) * 100;
    const decayed =
      attributes * DISTANCE_FACTORS[bands.distanceBand] * TIME_FACTORS[bands.timeBand];
    score = Math.min(decayed, coverage.cap);
  } else if (distance <= MINIMAL_MAX_DISTANCE_METERS && bands.timeBand === 'SAME_DAY') {
    score = MINIMAL_SCORE;
  }
  if (score !== null) {
    score = Math.round(chip === 'DIFFERENT' ? score * DIFFERENT_CHIP_FACTOR : score);
  }

  const having = (accept: (credit: number) => boolean) =>
    comparisons.filter(({ credit }) => accept(credit)).map(({ attribute }) => attribute);

  return {
    score,
    pointsInPlay,
    chip,
    explanation: {
      minimal: !coverage,
      matched: having((credit) => credit === 1),
      partial: having((credit) => credit > 0 && credit < 1),
      mismatched: having((credit) => credit === 0),
      ...bands,
    },
  };
}

/** A different chip is listed whatever its score, so a typing mistake hides nothing. */
export function isSuggestion({ score, chip }: ScoreResult): boolean {
  return score !== null && (chip !== null || score >= THRESHOLDS.suggest);
}

/** Whether the match alone is reason enough to interrupt the owner. */
export function isCriticalMatch({ score, chip, pointsInPlay }: ScoreResult): boolean {
  if (score === null || chip === 'DIFFERENT') return false;
  if (chip === 'SAME') return true;
  return score >= THRESHOLDS.critical && pointsInPlay >= THRESHOLDS.criticalPoints;
}

/** Whether a sighting sent from the page of a report is linked to it from the start. */
export function canBeBornLinked(failed: FilterFailure[], { score }: ScoreResult): boolean {
  return failed.length === 0 && score !== null && score >= THRESHOLDS.suggest;
}
