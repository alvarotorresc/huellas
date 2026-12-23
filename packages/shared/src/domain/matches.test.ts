import { describe, expect, it } from 'vitest';
import { MATCH_ORIGINS, MATCH_STATUSES } from './enums.js';
import { keepsSightingAlive } from './matches.js';

describe('keepsSightingAlive', () => {
  const cases = MATCH_STATUSES.flatMap((status) =>
    MATCH_ORIGINS.flatMap((origin) =>
      [null, new Date('2026-01-01T00:00:00Z')].map((endorsedBySighterAt) => ({
        status,
        origin,
        endorsedBySighterAt,
      })),
    ),
  );

  it.each(cases)('$status, $origin, endorsed: $endorsedBySighterAt', (match) => {
    const byPerson = match.origin !== 'SUGGESTED' || match.endorsedBySighterAt !== null;
    const expected =
      match.status === 'ACCEPTED' ||
      match.status === 'UNSURE' ||
      (match.status === 'PENDING' && byPerson);

    expect(keepsSightingAlive(match)).toBe(expected);
  });

  it('should ignore an untouched automatic suggestion', () => {
    expect(
      keepsSightingAlive({ status: 'PENDING', origin: 'SUGGESTED', endorsedBySighterAt: null }),
    ).toBe(false);
  });
});
