import type {
  CoatLength,
  CollarColor,
  CollarStatus,
  Color,
  Mark,
  Sex,
  Size,
  Species,
} from '../domain/enums.js';
import type { DistanceBand, TimeBand } from '../geo/bands.js';
import type { LatLng } from '../geo/distance.js';
import type { Attribute } from './constants.js';

/** What both a report and a sighting say about an animal. */
export interface Traits {
  species: Species;
  /** Empty means that the colour is unknown. */
  colors: Color[];
  size: Size | null;
  sex: Sex | null;
  coatLength: CoatLength | null;
  breedKey: string | null;
  collar: CollarStatus | null;
  collarColor: CollarColor | null;
  marks: Mark[];
  /** The person looked and saw no marks, which is not the same as not saying. */
  noMarksSeen: boolean;
  chipNumber: string | null;
}

/** When and where the animal was lost or seen. */
export interface Event {
  at: Date;
  point: LatLng;
  /** The point was typed as an address instead of taken from the device. */
  fromAddress: boolean;
}

export type Subject = Traits & Event;

export type FilterFailure = 'SPECIES' | 'BEFORE_LOSS' | 'TOO_FAR';

export interface ScoreResult {
  /** `null` means that the pair is not scored. */
  score: number | null;
  pointsInPlay: number;
  chip: 'SAME' | 'DIFFERENT' | null;
  explanation: {
    /** There was no attribute to compare. */
    minimal: boolean;
    matched: Attribute[];
    partial: Attribute[];
    mismatched: Attribute[];
    distanceBand: DistanceBand;
    timeBand: TimeBand;
  };
}

/** A scored pair, with what is needed to order it among others. */
export interface Candidate {
  /** Of what is listed. Settles ties, so that a list never changes order by itself. */
  id: string;
  result: ScoreResult;
  /** Whoever published the sighting has the animal. */
  inCustody: boolean;
  occurredAt: Date;
  distanceMeters: number;
}
