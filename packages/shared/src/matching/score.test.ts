import { describe, expect, it } from 'vitest';
import { THRESHOLDS, WEIGHTS } from './constants.js';
import type { Attribute } from './constants.js';
import { canBeBornLinked, isCriticalMatch, isSuggestion, scoreMatch } from './score.js';
import { hoursAfter, north, subject } from './subjects.fixtures.js';
import type { ScoreResult, Subject, Traits } from './types.js';

type Outcome = 'full' | 'none' | 'out' | number;

/** Attributes that always agree, added next to the one under test. */
const COMPANIONS: [Attribute, Partial<Traits>][] = [
  ['SIZE', { size: 'SMALL' }],
  ['COAT_LENGTH', { coatLength: 'SHORT' }],
  ['SEX', { sex: 'MALE' }],
];

/** Highest score allowed with those points in play. */
const capFor = (points: number) =>
  points >= 60 ? 100 : points >= 40 ? 70 : points >= 25 ? 55 : 45;

/** The result of one attribute on its own: full, partial, none or left out. */
function outcomeOf(attribute: Attribute, report: Partial<Traits>, sighting: Partial<Traits>) {
  const { pointsInPlay, explanation } = scoreMatch(subject(report), subject(sighting));

  if (pointsInPlay === 0) return 'out';
  expect(pointsInPlay).toBe(WEIGHTS[attribute]);
  if (explanation.matched.includes(attribute)) return 'full';
  if (explanation.mismatched.includes(attribute)) return 'none';
  expect(explanation.partial).toEqual([attribute]);
  return 'partial';
}

/** Checks the exact share, next to attributes that agree so the cap stays high. */
function expectShare(
  attribute: Attribute,
  report: Partial<Traits>,
  sighting: Partial<Traits>,
  share: number,
) {
  const companions = COMPANIONS.filter(([name]) => name !== attribute);
  const extra = Object.assign({}, ...companions.map(([, traits]) => traits)) as Partial<Traits>;
  const points = companions.reduce((sum, [name]) => sum + WEIGHTS[name], WEIGHTS[attribute]);
  const value = ((points - WEIGHTS[attribute] * (1 - share)) / points) * 100;
  const { score } = scoreMatch(
    subject({ ...extra, ...report }),
    subject({ ...extra, ...sighting }),
  );

  expect(score).toBe(Math.round(Math.min(value, capFor(points))));
}

describe.each<[Attribute, Partial<Traits>, Partial<Traits>, Outcome]>([
  ['SIZE', { size: 'SMALL' }, { size: 'SMALL' }, 'full'],
  ['SIZE', { size: 'SMALL' }, { size: 'MEDIUM' }, 0.5],
  ['SIZE', { size: 'LARGE' }, { size: 'MEDIUM' }, 0.5],
  ['SIZE', { size: 'SMALL' }, { size: 'LARGE' }, 'none'],
  ['SIZE', { size: 'SMALL' }, {}, 'out'],
  ['SIZE', {}, { size: 'SMALL' }, 'out'],
  ['COAT_LENGTH', { coatLength: 'LONG' }, { coatLength: 'LONG' }, 'full'],
  ['COAT_LENGTH', { coatLength: 'LONG' }, { coatLength: 'MEDIUM' }, 0.5],
  ['COAT_LENGTH', { coatLength: 'LONG' }, { coatLength: 'SHORT' }, 'none'],
  ['COAT_LENGTH', { coatLength: 'LONG' }, {}, 'out'],
  ['SEX', { sex: 'MALE' }, { sex: 'MALE' }, 'full'],
  ['SEX', { sex: 'MALE' }, { sex: 'FEMALE' }, 'none'],
  ['SEX', { sex: 'MALE' }, {}, 'out'],
  ['SEX', {}, { sex: 'MALE' }, 'out'],
  ['COLORS', { colors: ['BROWN', 'WHITE'] }, { colors: ['BROWN'] }, 'full'],
  ['COLORS', { colors: ['BROWN', 'WHITE'] }, { colors: ['BROWN', 'BLACK'] }, 0.5],
  ['COLORS', { colors: ['BROWN'] }, { colors: ['BROWN', 'BROWN'] }, 'full'],
  ['COLORS', { colors: ['BROWN'] }, { colors: ['TAN'] }, 0.5],
  ['COLORS', { colors: ['TAN'] }, { colors: ['BROWN'] }, 0.5],
  ['COLORS', { colors: ['BLACK'] }, { colors: ['TAN'] }, 'none'],
  ['COLORS', { colors: ['BLACK'] }, { colors: ['MIXED'] }, 0.5],
  ['COLORS', { colors: ['MIXED'] }, { colors: ['BLACK', 'WHITE'] }, 0.5],
  ['COLORS', { colors: ['MIXED'] }, { colors: ['MIXED'] }, 'full'],
  ['COLORS', { colors: ['BLACK'] }, { colors: ['BLACK', 'MIXED'] }, 0.75],
  ['COLORS', { colors: ['TRICOLOR'] }, { colors: ['WHITE'] }, 'none'],
  ['COLORS', { colors: ['BLACK'] }, {}, 'out'],
  ['COLORS', {}, { colors: ['BLACK'] }, 'out'],
  ['COLLAR', { collar: 'NO' }, { collar: 'NO' }, 'full'],
  [
    'COLLAR',
    { collar: 'YES', collarColor: 'GREY' },
    { collar: 'YES', collarColor: 'GREY' },
    'full',
  ],
  ['COLLAR', { collar: 'YES', collarColor: 'GREY' }, { collar: 'YES' }, 'full'],
  ['COLLAR', { collar: 'YES' }, { collar: 'YES', collarColor: 'GREY' }, 'full'],
  ['COLLAR', { collar: 'YES', collarColor: 'GREY' }, { collar: 'YES', collarColor: 'RED' }, 0.4],
  ['COLLAR', { collar: 'YES' }, { collar: 'NO' }, 0.25],
  ['COLLAR', { collar: 'NO' }, { collar: 'YES' }, 'none'],
  ['COLLAR', { collar: 'YES' }, {}, 'out'],
  ['COLLAR', {}, { collar: 'NO' }, 'out'],
  ['MARKS', { marks: ['LIMPS'] }, { marks: ['LIMPS', 'VERY_THIN'] }, 'full'],
  ['MARKS', { marks: ['LIMPS', 'TORN_EAR'] }, { marks: ['LIMPS'] }, 0.5],
  ['MARKS', { marks: ['MISSING_LEG'] }, { marks: ['LIMPS'] }, 0.5],
  ['MARKS', { marks: ['LIMPS'] }, { marks: ['MISSING_LEG'] }, 'full'],
  ['MARKS', { marks: ['LIMPS'] }, { marks: ['TORN_EAR'] }, 'none'],
  ['MARKS', { marks: ['LIMPS'] }, { noMarksSeen: true }, 0.25],
  ['MARKS', { marks: ['LIMPS'] }, {}, 'out'],
  ['MARKS', { marks: ['LIMPS'] }, { marks: ['OTHER'] }, 'out'],
  ['MARKS', { marks: ['OTHER'] }, { marks: ['OTHER'] }, 'out'],
  ['MARKS', {}, { marks: ['LIMPS'] }, 'out'],
  ['MARKS', {}, { noMarksSeen: true }, 'out'],
  ['BREED', { breedKey: 'beagle' }, { breedKey: 'beagle' }, 'full'],
  ['BREED', { breedKey: 'mixed' }, { breedKey: 'mixed' }, 'full'],
  ['BREED', { breedKey: 'beagle' }, { breedKey: 'boxer' }, 'none'],
  ['BREED', { breedKey: 'beagle' }, { breedKey: 'mixed' }, 'out'],
  ['BREED', { breedKey: 'mixed' }, { breedKey: 'beagle' }, 'out'],
  ['BREED', { breedKey: 'european_shorthair' }, { breedKey: 'persa' }, 'out'],
  ['BREED', { breedKey: 'beagle' }, {}, 'out'],
])('%s: report %j, sighting %j', (attribute, report, sighting, outcome) => {
  it(`should be ${outcome}`, () => {
    const expected = typeof outcome === 'number' ? 'partial' : outcome;
    expect(outcomeOf(attribute, report, sighting)).toBe(expected);
    if (typeof outcome === 'number') expectShare(attribute, report, sighting, outcome);
  });
});

// Each set of traits agrees completely and puts exactly those points in play.
const AGREEING: [number, Partial<Traits>][] = [
  [5, { sex: 'MALE' }],
  [20, { size: 'SMALL' }],
  [25, { colors: ['BLACK'] }],
  [35, { colors: ['BLACK'], coatLength: 'SHORT' }],
  [45, { colors: ['BLACK'], size: 'SMALL' }],
  [55, { colors: ['BLACK'], size: 'SMALL', coatLength: 'SHORT' }],
  [60, { colors: ['BLACK'], size: 'SMALL', collar: 'NO' }],
  [
    100,
    {
      colors: ['BLACK'],
      size: 'SMALL',
      collar: 'NO',
      marks: ['LIMPS'],
      coatLength: 'SHORT',
      breedKey: 'beagle',
      sex: 'MALE',
    },
  ],
];

describe('coverage cap', () => {
  it.each(AGREEING)('should limit a perfect agreement over %i points', (points, traits) => {
    const result = scoreMatch(subject(traits), subject(traits));

    expect(result).toMatchObject({ score: capFor(points), pointsInPlay: points });
    expect(isCriticalMatch(result)).toBe(points >= 60);
  });
});

describe('distance and time', () => {
  const traits = AGREEING.at(-1)?.[1] ?? {};
  const report = subject(traits);
  const seen = (overrides: Partial<Subject>) =>
    scoreMatch(report, subject({ ...traits, ...overrides })).score;

  it.each([
    [999, 100],
    [1_001, 95],
    [3_001, 85],
    [5_001, 70],
    [10_001, 50],
    [25_999, 50],
    [26_001, null],
  ])('should weigh %i metres as %s', (meters, score) => {
    expect(seen({ point: north(meters) })).toBe(score);
  });

  it.each([
    [-6.001, null],
    [-6, 90],
    [-0.001, 90],
    [0, 100],
    [24, 100],
    [25, 95],
    [73, 90],
    [169, 80],
    [721, 70],
    [10_000, 70],
  ])('should weigh %f hours as %s', (hours, score) => {
    expect(seen({ at: hoursAfter(hours) })).toBe(score);
  });

  it('should add the tolerance once when a point was typed as an address', () => {
    const point = north(800);

    expect(seen({ point })).toBe(100);
    expect(seen({ point, fromAddress: true })).toBe(95);
    expect(
      scoreMatch({ ...report, fromAddress: true }, { ...report, point, fromAddress: true }).score,
    ).toBe(95);
  });
});

describe('sighting with nothing to compare', () => {
  const result = (overrides: Partial<Subject>) => scoreMatch(subject(), subject(overrides));

  it.each<[string, Partial<Subject>, number | null]>([
    ['near and recent', { point: north(1_999), at: hoursAfter(23) }, 45],
    ['at the very time of the loss', {}, 45],
    ['too far', { point: north(2_001) }, null],
    ['too late', { at: hoursAfter(25) }, null],
    ['before the loss', { at: hoursAfter(-1) }, null],
  ])('should score it when %s', (_case, overrides, score) => {
    expect(result(overrides)).toMatchObject({
      score,
      pointsInPlay: 0,
      explanation: { minimal: true },
    });
  });

  it('should be listed but never interrupt', () => {
    expect(isSuggestion(result({}))).toBe(true);
    expect(isCriticalMatch(result({}))).toBe(false);
  });
});

describe('microchip', () => {
  const chip = '941000012345678';
  const report = subject({ chipNumber: chip, size: 'SMALL' });

  it('should be a sure match whatever else differs', () => {
    const sighting = subject({
      chipNumber: ' 941-000 012345678 ',
      size: 'LARGE',
      point: north(300_000),
      at: hoursAfter(-500),
    });
    const result = scoreMatch(report, sighting);

    expect(result).toMatchObject({ score: 100, chip: 'SAME', pointsInPlay: 0 });
    expect(isSuggestion(result)).toBe(true);
    expect(isCriticalMatch(result)).toBe(true);
  });

  it('should not override the species', () => {
    const result = scoreMatch(report, subject({ species: 'CAT', chipNumber: chip }));

    expect(result).toMatchObject({ score: null, chip: null });
    expect(isSuggestion(result)).toBe(false);
  });

  it('should keep only a quarter of the score when the chip differs', () => {
    const traits = AGREEING.at(-1)?.[1] ?? {};
    const result = scoreMatch(
      subject({ ...traits, chipNumber: chip }),
      subject({ ...traits, chipNumber: '941000099999999' }),
    );

    expect(result).toMatchObject({ score: 25, chip: 'DIFFERENT' });
    expect(isSuggestion(result)).toBe(true);
    expect(isCriticalMatch(result)).toBe(false);
  });

  it('should also cut the fixed score of a sighting with nothing to compare', () => {
    const result = scoreMatch(
      subject({ chipNumber: chip }),
      subject({ chipNumber: '941000099999999' }),
    );

    expect(result.score).toBe(11);
  });

  it('should not list a different chip that the filters rule out', () => {
    const result = scoreMatch(
      report,
      subject({ chipNumber: '941000099999999', point: north(30_000) }),
    );

    expect(result).toMatchObject({ score: null, chip: 'DIFFERENT' });
    expect(isSuggestion(result)).toBe(false);
  });
});

describe('thresholds', () => {
  const result = (score: number | null, pointsInPlay = 60): ScoreResult => ({
    score,
    pointsInPlay,
    chip: null,
    explanation: {
      minimal: false,
      matched: [],
      partial: [],
      mismatched: [],
      distanceBand: 'LT_1',
      timeBand: 'SAME_DAY',
    },
  });

  it('should be the agreed figures', () => {
    expect(THRESHOLDS).toEqual({
      suggest: 40,
      critical: 70,
      criticalPoints: 60,
      finderList: 5,
      draftList: 10,
      similar: 5,
    });
  });

  it('should suggest from 40', () => {
    expect(isSuggestion(result(39))).toBe(false);
    expect(isSuggestion(result(40))).toBe(true);
    expect(isSuggestion(result(null))).toBe(false);
  });

  it('should interrupt from 70 over 60 points', () => {
    expect(isCriticalMatch(result(69))).toBe(false);
    expect(isCriticalMatch(result(70))).toBe(true);
    expect(isCriticalMatch(result(100, 59))).toBe(false);
    expect(isCriticalMatch(result(null))).toBe(false);
  });

  it('should link from the start only what passes the filters and reaches 40', () => {
    expect(canBeBornLinked([], result(40))).toBe(true);
    expect(canBeBornLinked([], result(39))).toBe(false);
    expect(canBeBornLinked([], result(null))).toBe(false);
    expect(canBeBornLinked(['SPECIES'], result(100))).toBe(false);
  });
});
