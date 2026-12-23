// Every figure of the matching rules. They are a starting point, to be adjusted
// once there is data about which suggestions owners accept.
import type { DistanceBand, TimeBand } from '../geo/bands.js';

/** Attributes both forms share, from the heaviest to the lightest. */
export const ATTRIBUTES = [
  'COLORS',
  'SIZE',
  'COLLAR',
  'MARKS',
  'COAT_LENGTH',
  'BREED',
  'SEX',
] as const;
export type Attribute = (typeof ATTRIBUTES)[number];

export const WEIGHTS: Record<Attribute, number> = {
  COLORS: 25,
  SIZE: 20,
  COLLAR: 15,
  MARKS: 15,
  COAT_LENGTH: 10,
  BREED: 10,
  SEX: 5,
};

/** Share of the weight that an attribute earns when it only partly agrees. */
export const CREDITS = {
  similarColor: 0.5,
  unnamedColorMix: 0.5,
  adjacentStep: 0.5,
  differentCollarColor: 0.4,
  collarGone: 0.25,
  noMarksSeen: 0.25,
} as const;

// Every distance is measured between published points, which are the middles of the
// cells that hold the real places: up to 500 m away from each. The limits leave room
// for that.
export const FILTERS = {
  maxDistanceMeters: 26_000,
  /** Added once when either point was typed as an address. */
  addressToleranceMeters: 300,
  /** How long before the declared time of the loss a sighting still counts. */
  beforeLossHours: 6,
} as const;

export const DISTANCE_FACTORS: Record<DistanceBand, number> = {
  LT_1: 1,
  '1_3': 0.95,
  '3_5': 0.85,
  '5_10': 0.7,
  GT_10: 0.5,
};

export const TIME_FACTORS: Record<TimeBand, number> = {
  BEFORE: 0.9,
  SAME_DAY: 1,
  '1_3_DAYS': 0.95,
  '3_7_DAYS': 0.9,
  '1_4_WEEKS': 0.8,
  OVER_MONTH: 0.7,
};

/** Highest score allowed by how much there was to compare, largest minimum first. */
export const COVERAGE_CAPS = [
  { minPoints: 60, cap: 100 },
  { minPoints: 40, cap: 70 },
  { minPoints: 25, cap: 55 },
  { minPoints: 1, cap: 45 },
] as const;

/** A sighting with nothing to compare is only suggested when near and recent. */
export const MINIMAL_SCORE = 45;
export const MINIMAL_MAX_DISTANCE_METERS = 2_000;

export const DIFFERENT_CHIP_FACTOR = 0.25;

export const THRESHOLDS = {
  suggest: 40,
  critical: 70,
  criticalPoints: 60,
  finderList: 5,
  draftList: 10,
  similar: 5,
} as const;

/** Two sightings this close in space and time may show the same animal. */
export const SIMILAR_SIGHTING = { maxDistanceMeters: 1_800, maxHoursApart: 72 } as const;
