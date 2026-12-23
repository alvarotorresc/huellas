// Scores are worked out between published points, which may be almost a kilometre
// closer or farther apart than the real places. These are the worked examples seen
// from there, wherever the grid happens to fall.
import { describe, expect, it } from 'vitest';
import { METERS_PER_DEGREE, distanceMeters, radians } from '../geo/distance.js';
import type { LatLng } from '../geo/distance.js';
import { publicPoint } from '../geo/zone.js';
import { isSuggestion, scoreMatch } from './score.js';
import { HOME, hoursAfter, subject } from './subjects.fixtures.js';
import type { Subject } from './types.js';

const toby = subject({
  colors: ['BROWN', 'WHITE'],
  size: 'MEDIUM',
  coatLength: 'SHORT',
  sex: 'MALE',
  breedKey: 'mixed',
  collar: 'YES',
  collarColor: 'RED',
  marks: ['LIMPS'],
});
const nala = subject({
  colors: ['BROWN'],
  size: 'MEDIUM',
  coatLength: 'SHORT',
  sex: 'FEMALE',
  collar: 'NO',
});
const glimpse: Partial<Subject> = {
  colors: ['BROWN'],
  size: 'MEDIUM',
  collar: 'YES',
  collarColor: 'RED',
};

/** Two places the given distance apart, anywhere over a few cells. */
function placements(meters: number, count = 2_000): [LatLng, LatLng][] {
  let state = 7;
  const random = () => (state = (state * 48_271) % 2_147_483_647) / 2_147_483_647;

  return Array.from({ length: count }, () => {
    const from = { lat: HOME.lat + random() * 0.05, lng: HOME.lng + random() * 0.05 };
    const bearing = random() * 2 * Math.PI;
    const to = {
      lat: from.lat + (meters * Math.cos(bearing)) / METERS_PER_DEGREE,
      lng:
        from.lng + (meters * Math.sin(bearing)) / (METERS_PER_DEGREE * Math.cos(radians(from.lat))),
    };
    return [from, to];
  });
}

/** Name, report, what was seen, meters apart, hours after and the scores it may get. */
const EXAMPLES: [string, Subject, Partial<Subject>, number, number, number[]][] = [
  ['a photo and nothing else', toby, {}, 1_000, 1, [45]],
  ['the same, looking closer', toby, glimpse, 400, 1, [100]],
  ['the same against another dog', nala, glimpse, 1_500, 48, [68, 71]],
  [
    'the dog taken in',
    toby,
    {
      colors: ['BROWN', 'WHITE'],
      size: 'MEDIUM',
      coatLength: 'MEDIUM',
      sex: 'MALE',
      collar: 'YES',
      collarColor: 'RED',
      marks: ['LIMPS'],
    },
    300,
    48,
    [90],
  ],
  [
    'another dog, white',
    toby,
    { colors: ['WHITE'], size: 'LARGE', coatLength: 'LONG', collar: 'NO' },
    2_000,
    5,
    [53],
  ],
  ['only a colour', toby, { colors: ['BROWN'] }, 2_000, 5, [55]],
  [
    'held by a shelter',
    nala,
    { colors: ['BROWN'], size: 'MEDIUM', coatLength: 'SHORT', sex: 'FEMALE', collar: 'NO' },
    1_500,
    72,
    [90, 95],
  ],
];

describe('the worked examples between published points', () => {
  it.each(EXAMPLES)(
    'should still be suggested: %s',
    (_name, report, seen, meters, hours, scores) => {
      const found = new Set<number | null>();
      for (const [from, to] of placements(meters)) {
        const result = scoreMatch(
          { ...report, point: publicPoint(from), at: hoursAfter(0) },
          subject({ ...seen, point: publicPoint(to), at: hoursAfter(hours) }),
        );
        expect(isSuggestion(result)).toBe(true);
        found.add(result.score);
      }

      expect([...found].sort()).toEqual(scores);
    },
  );

  it('should never put two places a kilometre farther or closer than they are', () => {
    const off = placements(1_500, 20_000).map(
      ([from, to]) => distanceMeters(publicPoint(from), publicPoint(to)) - 1_500,
    );

    expect(Math.max(...off)).toBeLessThan(1_000);
    expect(Math.min(...off)).toBeGreaterThan(-1_000);
  });
});
