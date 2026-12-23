import { describe, expect, it } from 'vitest';
import { hardFilters, matchDistance } from './filters.js';
import { hoursAfter, north, subject } from './subjects.fixtures.js';
import type { FilterFailure, Subject } from './types.js';

const report = subject({ chipNumber: '941000012345678' });

describe('hardFilters', () => {
  it.each<[string, Partial<Subject>, FilterFailure[]]>([
    ['the same place and time', {}, []],
    ['another species', { species: 'CAT' }, ['SPECIES']],
    ['six hours before the loss', { at: hoursAfter(-6) }, []],
    ['more than six hours before', { at: hoursAfter(-6.01) }, ['BEFORE_LOSS']],
    ['months later', { at: hoursAfter(5_000) }, []],
    ['just within 26 km', { point: north(25_999) }, []],
    ['beyond 26 km', { point: north(26_001) }, ['TOO_FAR']],
    ['beyond 26 km once tolerated', { point: north(25_800), fromAddress: true }, ['TOO_FAR']],
    [
      'everything wrong',
      { species: 'CAT', at: hoursAfter(-24), point: north(30_000) },
      ['SPECIES', 'BEFORE_LOSS', 'TOO_FAR'],
    ],
    [
      'the same chip, far away and earlier',
      { chipNumber: '941000012345678', at: hoursAfter(-24), point: north(30_000) },
      [],
    ],
    [
      'another chip, far away',
      { chipNumber: '941000099999999', point: north(30_000) },
      ['TOO_FAR'],
    ],
  ])('should judge %s', (_case, overrides, failures) => {
    expect(hardFilters(report, subject(overrides))).toEqual(failures);
  });
});

describe('matchDistance', () => {
  it('should add 300 metres once for typed points', () => {
    const near = subject({ point: north(1_000) });

    expect(matchDistance(report, near)).toBeCloseTo(1_000, 3);
    expect(matchDistance(report, { ...near, fromAddress: true })).toBeCloseTo(1_300, 3);
    expect(
      matchDistance({ ...report, fromAddress: true }, { ...near, fromAddress: true }),
    ).toBeCloseTo(1_300, 3);
  });
});
