import { describe, expect, it } from 'vitest';
import { groupOverlapping } from './cluster';

const point = (id: string, x: number, y: number) => ({ id, x, y });

/** The same scattered points every run. */
function scattered(count: number) {
  let seed = 11;
  const random = () => (seed = (seed * 48_271) % 2_147_483_647) / 2_147_483_647;
  return Array.from({ length: count }, (_, i) => point(String(i), random() * 390, random() * 600));
}

describe('grouping of markers', () => {
  it('should leave apart what does not overlap', () => {
    const groups = groupOverlapping([point('a', 0, 0), point('b', 70, 0)], 60, 60);

    expect(groups.map((group) => group.ids)).toEqual([['a'], ['b']]);
  });

  it('should put what overlaps under one, named by the first', () => {
    const groups = groupOverlapping([point('a', 0, 0), point('b', 30, 20)], 60, 60);

    expect(groups).toEqual([{ ids: ['a', 'b'], x: 15, y: 10 }]);
  });

  it('should merge again when a group moves onto another', () => {
    const groups = groupOverlapping(
      [point('a', 0, 0), point('b', 80, 0), point('c', 55, 0)],
      60,
      60,
    );

    expect(groups).toHaveLength(1);
  });

  it.each([5, 40, 300])('should never let two of %i markers overlap or lose one', (count) => {
    const groups = groupOverlapping(scattered(count), 66, 72);

    for (const [i, a] of groups.entries()) {
      for (const b of groups.slice(i + 1)) {
        expect(Math.abs(a.x - b.x) >= 66 || Math.abs(a.y - b.y) >= 72).toBe(true);
      }
    }
    expect(new Set(groups.flatMap((group) => group.ids)).size).toBe(count);
  });
});
