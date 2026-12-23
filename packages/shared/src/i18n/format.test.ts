import { describe, expect, it } from 'vitest';
import { formatText } from './format.js';

describe('formatText', () => {
  it('should fill every placeholder', () => {
    expect(formatText('{a} y {b}, {a}', { a: 'uno', b: 2 })).toBe('uno y 2, uno');
  });

  it('should fail when a value is missing', () => {
    expect(() => formatText('{a}', {})).toThrow('Missing value for "{a}"');
  });
});
