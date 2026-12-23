import { describe, expect, it } from 'vitest';
import { distanceBand, timeBand } from './bands.js';

const LOST_AT = new Date('2026-03-10T18:30:00Z');
const HOUR = 60 * 60 * 1000;
const after = (hours: number) => new Date(LOST_AT.getTime() + hours * HOUR);

describe('distanceBand', () => {
  it.each([
    [0, 'LT_1'],
    [1000, 'LT_1'],
    [1001, '1_3'],
    [3000, '1_3'],
    [3001, '3_5'],
    [5000, '3_5'],
    [5001, '5_10'],
    [10000, '5_10'],
    [10001, 'GT_10'],
    [400000, 'GT_10'],
  ])('should place %i metres in %s', (meters, band) => {
    expect(distanceBand(meters)).toBe(band);
  });
});

describe('timeBand', () => {
  it.each([
    [-1, 'BEFORE'],
    [0, 'SAME_DAY'],
    [24, 'SAME_DAY'],
    [24.001, '1_3_DAYS'],
    [72, '1_3_DAYS'],
    [72.001, '3_7_DAYS'],
    [168, '3_7_DAYS'],
    [168.001, '1_4_WEEKS'],
    [720, '1_4_WEEKS'],
    [720.001, 'OVER_MONTH'],
  ])('should place %f hours after the loss in %s', (hours, band) => {
    expect(timeBand(LOST_AT, after(hours))).toBe(band);
  });
});
