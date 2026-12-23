import { describe, expect, it } from 'vitest';
import { compareCandidates, isSimilarSighting } from './candidates.js';
import { scoreMatch } from './score.js';
import { hoursAfter, north, subject } from './subjects.fixtures.js';
import type { Candidate, ScoreResult, Subject } from './types.js';

const scored = scoreMatch(subject(), subject());

function candidate(
  overrides: Partial<Candidate> & { score?: number | null; chip?: ScoreResult['chip'] },
): Candidate {
  const { score = 50, chip = null, ...rest } = overrides;
  return {
    id: 'a',
    result: { ...scored, score, chip },
    inCustody: false,
    occurredAt: hoursAfter(0),
    distanceMeters: 500,
    ...rest,
  };
}

describe('compareCandidates', () => {
  // Already in the expected order: each one beats the next on a single rule.
  const ranked = [
    candidate({ chip: 'SAME', score: 100 }),
    candidate({ score: 100, inCustody: true }),
    candidate({ score: 80 }),
    candidate({ score: 50, inCustody: true }),
    candidate({ score: 50, occurredAt: hoursAfter(5) }),
    candidate({ score: 50 }),
    candidate({ score: 50, distanceMeters: 900 }),
    candidate({ score: null, inCustody: true }),
  ];

  it('should order by chip, score, custody, recency and distance', () => {
    expect([...ranked].reverse().sort(compareCandidates)).toEqual(ranked);
    expect([...ranked].sort(compareCandidates)).toEqual(ranked);
  });

  it('should order ties by identifier, whatever order they arrive in', () => {
    const tied = ['b', 'c', 'a'].map((id) => candidate({ id }));

    expect([...tied].sort(compareCandidates).map(({ id }) => id)).toEqual(['a', 'b', 'c']);
    expect(
      [...tied]
        .reverse()
        .sort(compareCandidates)
        .map(({ id }) => id),
    ).toEqual(['a', 'b', 'c']);
  });

  it('should treat identical candidates as equal', () => {
    expect(compareCandidates(candidate({}), candidate({}))).toBe(0);
    expect(compareCandidates(candidate({ score: null }), candidate({ score: null }))).toBe(0);
  });
});

describe('isSimilarSighting', () => {
  const confirmed = subject();

  it.each<[string, Partial<Subject>, boolean]>([
    ['close and soon after', { point: north(1_799), at: hoursAfter(71) }, true],
    ['three days earlier', { at: hoursAfter(-72) }, true],
    ['another species', { species: 'CAT' }, false],
    ['further than 1.8 km', { point: north(1_801) }, false],
    ['more than three days later', { at: hoursAfter(73) }, false],
    ['more than three days earlier', { at: hoursAfter(-73) }, false],
  ])('should judge a sighting %s', (_case, overrides, similar) => {
    expect(isSimilarSighting(confirmed, subject(overrides))).toBe(similar);
  });
});
