import { describe, expect, it } from 'vitest';
import { parseChipNumber } from './chip.js';

describe('parseChipNumber', () => {
  it.each([
    ['941000012345678', '941000012345678'],
    ['724 098-100.123 456', '724098100123456'],
    // Chips older than the standard.
    ['985121004', '985121004'],
    ['0a1b2c3d4e', '0A1B2C3D4E'],
  ])('should read "%s"', (input, stored) => {
    expect(parseChipNumber(input)).toBe(stored);
  });

  it.each([
    'DESCONOCIDO',
    'NOSEVEELCHIP',
    'ABCDEFABCD',
    'SINCHIP00',
    '000000000000000',
    '999999999999999',
    '000941000012345',
    '111111111',
    '123456789',
    '1234567890',
    '12345678',
    '1234567890123456',
    '94100000000000!',
    '',
  ])('should refuse "%s"', (input) => {
    expect(parseChipNumber(input)).toBeNull();
  });
});
