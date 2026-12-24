import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { parseTolerant } from './tolerant';

const photo = z.strictObject({ id: z.string() });
const open = z.strictObject({ state: z.literal('OPEN'), photos: z.array(photo) });
const closed = z.strictObject({ state: z.literal('CLOSED'), name: z.string() });

describe('reading an answer with fields this version does not know', () => {
  it('should leave them out, however deep they are', () => {
    const result = parseTolerant(z.array(open), [
      { state: 'OPEN', later: 1, photos: [{ id: 'a', later: true }] },
    ]);

    expect(result.data).toEqual([{ state: 'OPEN', photos: [{ id: 'a' }] }]);
  });

  it.each([
    ['union', z.union([open, closed])],
    ['discriminated union', z.discriminatedUnion('state', [open, closed])],
  ])('should find the shape that was meant in a %s', (_name, schema) => {
    const result = parseTolerant(schema, { state: 'CLOSED', name: 'Toby', later: 1 });

    expect(result.data).toEqual({ state: 'CLOSED', name: 'Toby' });
  });

  it('should not touch the answer it was given', () => {
    const answer = { state: 'CLOSED', name: 'Toby', later: 1 };

    parseTolerant(closed, answer);

    expect(answer.later).toBe(1);
  });

  it('should still refuse an answer that is missing something', () => {
    expect(parseTolerant(closed, { state: 'CLOSED', later: 1 }).success).toBe(false);
    expect(parseTolerant(z.union([open, closed]), { state: 'GONE' }).success).toBe(false);
  });
});
