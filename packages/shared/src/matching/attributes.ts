import { catalog, isMixedBreed } from '../catalogs/catalogs.js';
import { COAT_LENGTHS, SIZES } from '../domain/enums.js';
import type { Color, Mark } from '../domain/enums.js';
import { ATTRIBUTES, CREDITS } from './constants.js';
import type { Attribute } from './constants.js';
import type { Traits } from './types.js';

/**
 * How much of an attribute's weight a pair earns, from 0 to 1. `null` leaves the
 * attribute out: not knowing something never counts against anyone.
 */
type Comparison = (report: Traits, sighting: Traits) => number | null;

function colorCredit(color: Color, reportColors: Color[]): number {
  const { similarPairs, wildcard } = catalog.colors;
  if (reportColors.includes(color)) return 1;
  if (color === wildcard || reportColors.includes(wildcard)) return CREDITS.unnamedColorMix;

  const similar = similarPairs.some(
    (pair) => pair.includes(color) && pair.some((other) => reportColors.includes(other)),
  );
  return similar ? CREDITS.similarColor : 0;
}

// Averaged over the colours of the sighting: whoever glances at an animal often
// names only the main one, and that must not count against the right report.
const colors: Comparison = (report, sighting) => {
  if (report.colors.length === 0 || sighting.colors.length === 0) return null;

  const seen = [...new Set(sighting.colors)];
  return seen.reduce((sum, color) => sum + colorCredit(color, report.colors), 0) / seen.length;
};

function ordered<Value>(scale: readonly Value[], a: Value | null, b: Value | null) {
  if (a === null || b === null) return null;

  const steps = Math.abs(scale.indexOf(a) - scale.indexOf(b));
  if (steps === 0) return 1;
  return steps === 1 ? CREDITS.adjacentStep : 0;
}

const collar: Comparison = (report, sighting) => {
  if (report.collar === null || sighting.collar === null) return null;
  if (report.collar !== sighting.collar) {
    // A collar can come off; an animal does not put one on by itself.
    return report.collar === 'YES' ? CREDITS.collarGone : 0;
  }
  const bothColored = report.collarColor !== null && sighting.collarColor !== null;
  return bothColored && report.collarColor !== sighting.collarColor
    ? CREDITS.differentCollarColor
    : 1;
};

/** Marks that can be compared, adding the ones implied by others. */
export function comparableMarks(marks: Mark[]): Set<Mark> {
  const all = marks.flatMap((mark) => [mark, catalog.marks.implies[mark] ?? mark]);
  return new Set(all.filter((mark) => mark !== 'OTHER'));
}

// Only the marks of the report count: a sighting may add new ones, such as an
// animal that has grown thin in the street.
const marks: Comparison = (report, sighting) => {
  const wanted = [...comparableMarks(report.marks)];
  if (wanted.length === 0) return null;
  if (sighting.noMarksSeen) return CREDITS.noMarksSeen;

  const seen = comparableMarks(sighting.marks);
  if (seen.size === 0) return null;
  return wanted.filter((mark) => seen.has(mark)).length / wanted.length;
};

const breed: Comparison = ({ breedKey: a }, { breedKey: b }) => {
  if (a === null || b === null) return null;
  if (a === b) return 1;
  return isMixedBreed(a) || isMixedBreed(b) ? null : 0;
};

const COMPARISONS: Record<Attribute, Comparison> = {
  COLORS: colors,
  SIZE: (report, sighting) => ordered(SIZES, report.size, sighting.size),
  COLLAR: collar,
  MARKS: marks,
  COAT_LENGTH: (report, sighting) => ordered(COAT_LENGTHS, report.coatLength, sighting.coatLength),
  BREED: breed,
  SEX: (report, sighting) => {
    if (report.sex === null || sighting.sex === null) return null;
    return report.sex === sighting.sex ? 1 : 0;
  },
};

/** The attributes in play, with what each one earns. */
export function compareAttributes(report: Traits, sighting: Traits) {
  return ATTRIBUTES.flatMap((attribute) => {
    const credit = COMPARISONS[attribute](report, sighting);
    return credit === null ? [] : [{ attribute, credit }];
  });
}
