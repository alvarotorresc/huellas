import { describe, expect, it } from 'vitest';
import { writtenMoment } from './moment.js';

describe('writtenMoment', () => {
  const evening = new Date('2026-12-22T18:20:00Z');

  it('should say the day and the exact time of the mainland', () => {
    expect(writtenMoment(evening, { lat: 37.4, lng: -6 })).toBe(
      'Martes 22 de diciembre, a las 19:20',
    );
    expect(writtenMoment(evening, null)).toContain('19:20');
  });

  it('should read it an hour earlier in the Canary Islands', () => {
    expect(writtenMoment(evening, { lat: 28.1, lng: -15.4 })).toContain('a las 18:20');
  });

  it('should say «a la» at one o’clock', () => {
    expect(writtenMoment(new Date('2026-12-22T00:05:00Z'), null)).toContain('a la 1:05');
  });
});
