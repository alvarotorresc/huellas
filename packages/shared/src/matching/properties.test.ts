// Rules that must hold for any pair, checked over many generated ones.
import { describe, expect, it } from 'vitest';
import { COAT_LENGTHS, COLLAR_COLORS, COLORS, MARKS, SEXES, SIZES } from '../domain/enums.js';
import { MATCHING_TEXTS } from '../i18n/index.js';
import { ATTRIBUTES, WEIGHTS } from './constants.js';
import { describeMatch } from './describe.js';
import { hardFilters } from './filters.js';
import { isCriticalMatch, isSuggestion, scoreMatch } from './score.js';
import { hoursAfter, north, subject } from './subjects.fixtures.js';
import type { Subject } from './types.js';

/** Small deterministic generator, so that a failure can be repeated. */
function generator(seed: number) {
  let state = seed;
  const next = () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296;
  };
  const pick = <Value>(values: readonly Value[]) =>
    values[Math.floor(next() * values.length)] as Value;
  const maybe = <Value>(values: readonly Value[]) => (next() < 0.4 ? null : pick(values));
  const some = <Value>(values: readonly Value[]) =>
    Array.from({ length: Math.floor(next() * 4) }, () => pick(values));

  return (): Subject => {
    const collar = maybe(['YES', 'NO'] as const);
    const marks = some(MARKS);
    return subject({
      species: next() < 0.9 ? 'DOG' : 'CAT',
      colors: some(COLORS),
      size: maybe(SIZES),
      sex: maybe(SEXES),
      coatLength: maybe(COAT_LENGTHS),
      breedKey: maybe(['mixed', 'beagle', 'boxer']),
      collar,
      collarColor: collar === 'YES' ? maybe(COLLAR_COLORS) : null,
      marks,
      noMarksSeen: marks.length === 0 && next() < 0.3,
      chipNumber: next() < 0.8 ? null : pick(['941000012345678', '941000099999999']),
      at: hoursAfter(next() * 1_000 - 12),
      point: north(next() ** 3 * 30_000),
      fromAddress: next() < 0.2,
    });
  };
}

const random = generator(20_240_101);
const PAIRS = Array.from({ length: 5_000 }, () => [random(), random()] as const);

describe('any pair', () => {
  it('should get a whole score between 0 and 100, or none', () => {
    for (const [report, sighting] of PAIRS) {
      const { score, pointsInPlay, chip } = scoreMatch(report, sighting);

      if (score !== null) {
        expect(Number.isInteger(score)).toBe(true);
        expect(score).toBeGreaterThanOrEqual(0);
        expect(score).toBeLessThanOrEqual(chip === 'DIFFERENT' ? 25 : 100);
        if (chip !== 'SAME' && pointsInPlay < 60) expect(score).toBeLessThanOrEqual(70);
      }
    }
  });

  it('should not score what the filters rule out', () => {
    for (const [report, sighting] of PAIRS) {
      const result = scoreMatch(report, sighting);

      if (hardFilters(report, sighting).length > 0) {
        expect(result.score).toBeNull();
        expect(isSuggestion(result)).toBe(false);
      }
    }
  });

  it('should only interrupt with something it also suggests', () => {
    for (const [report, sighting] of PAIRS) {
      const result = scoreMatch(report, sighting);
      if (isCriticalMatch(result)) expect(isSuggestion(result)).toBe(true);
    }
  });

  it('should count in play exactly the attributes it reports', () => {
    for (const [report, sighting] of PAIRS) {
      const { pointsInPlay, explanation } = scoreMatch(report, sighting);
      const named = [...explanation.matched, ...explanation.partial, ...explanation.mismatched];

      expect(new Set(named).size).toBe(named.length);
      expect(named.every((attribute) => ATTRIBUTES.includes(attribute))).toBe(true);
      expect(named.reduce((sum, attribute) => sum + WEIGHTS[attribute], 0)).toBe(pointsInPlay);
    }
  });

  it('should never count what one side does not know', () => {
    for (const [report, sighting] of PAIRS) {
      const silent = { ...sighting, size: null, sex: null, colors: [] };
      const { explanation } = scoreMatch(report, silent);
      const named = [...explanation.matched, ...explanation.partial, ...explanation.mismatched];

      expect(named).not.toContain('SIZE');
      expect(named).not.toContain('SEX');
      expect(named).not.toContain('COLORS');
    }
  });

  it('should never score higher for being further away or later', () => {
    for (const [report, sighting] of PAIRS) {
      const near = { ...sighting, point: report.point, at: report.at, chipNumber: null };
      const away = { ...near, point: north(6_000, report.point), at: hoursAfter(200, report.at) };
      const nearScore = scoreMatch(report, near).score;
      const awayScore = scoreMatch(report, away).score;

      if (nearScore !== null && awayScore !== null) {
        expect(awayScore).toBeLessThanOrEqual(nearScore);
      }
    }
  });

  it('should never put a distance, a date or a chip number in the explanation', () => {
    for (const [report, sighting] of PAIRS) {
      let sentence = describeMatch(scoreMatch(report, sighting)) ?? '';
      // The only figures allowed are the limits of the fixed ranges.
      for (const range of Object.values(MATCHING_TEXTS.es.distance)) {
        sentence = sentence.replace(range, '');
      }
      for (const range of Object.values(MATCHING_TEXTS.es.time)) {
        sentence = sentence.replace(range, '');
      }

      expect(sentence).not.toMatch(/\d|undefined|\{/);
    }
  });
});
