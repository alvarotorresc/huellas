import { describe, expect, it } from 'vitest';
import { spokenPhone } from './phone';

describe('a phone number on screen', () => {
  it('should group a Spanish number as it is read out', () => {
    expect(spokenPhone('+34612345678')).toBe('612 345 678');
  });

  it('should leave any other number as it came', () => {
    expect(spokenPhone('+351912345678')).toBe('+351912345678');
    expect(spokenPhone('612 345 678')).toBe('612 345 678');
  });
});
