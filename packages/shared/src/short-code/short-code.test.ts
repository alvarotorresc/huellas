import { describe, expect, it } from 'vitest';
import { ALPHABET, formatCode, generateCode, parseCode } from './short-code.js';

/** Hands out the given bytes in order, as many as asked for each time. */
function bytesFrom(values: number[]) {
  let next = 0;
  return (size: number) => Uint8Array.from(values.slice(next, (next += size)));
}

describe('ALPHABET', () => {
  it('should hold 31 characters that cannot be confused', () => {
    expect(new Set(ALPHABET).size).toBe(31);
    expect(ALPHABET).not.toMatch(/[01ILO]/);
  });
});

describe('generateCode', () => {
  it('should build a code of five characters from random bytes', () => {
    expect(generateCode(bytesFrom([0, 1, 30, 31, 61]))).toBe('23Z2Z');
  });

  it('should build a code of six characters when asked to', () => {
    expect(generateCode(bytesFrom([0, 0, 0, 0, 0, 1]), 6)).toBe('222223');
  });

  it('should discard the bytes that would favour some characters', () => {
    expect(generateCode(bytesFrom([248, 255, 1, 1, 1, 1, 1]))).toBe('33333');
  });

  it('should give every character the same chance', () => {
    const everyByte = Array.from({ length: 256 }, (_, byte) => byte);
    const counts = new Map<string, number>();
    const source = bytesFrom(Array.from({ length: 10 }, () => everyByte).flat());

    for (let index = 0; index < 496; index += 1) {
      for (const character of generateCode(source)) {
        counts.set(character, (counts.get(character) ?? 0) + 1);
      }
    }

    expect([...counts.values()]).toEqual(Array.from({ length: 31 }, () => 80));
  });
});

describe('parseCode', () => {
  it.each([
    ['7K2QX', '7K2QX'],
    ['7k2qx', '7K2QX'],
    ['h-7k2qx', '7K2QX'],
    ['H 7K2QX', '7K2QX'],
    ['  H - 7K2QX  ', '7K2QX'],
    ['H–7K2QX', '7K2QX'],
    ['7K2QXA', '7K2QXA'],
    ['H7K2Q', 'H7K2Q'],
    ['h-h7k2q', 'H7K2Q'],
  ])('should read "%s" as %s', (input, expected) => {
    expect(parseCode(input, 'H')).toBe(expected);
  });

  it.each([
    '',
    'H-',
    '7K2Q',
    '7K2QXAB',
    '7K2Q0',
    '7K2QO',
    '7K2Q1',
    '7K2QI',
    '7K2QL',
    '7K2 QX',
    'X-7K2QX',
    'H-7K2QX-2',
  ])('should reject "%s"', (input) => {
    expect(parseCode(input, 'H')).toBeNull();
  });

  it('should read back every code it formats', () => {
    const code = generateCode(bytesFrom([10, 20, 30, 40, 50]));
    expect(parseCode(formatCode(code, 'H'), 'H')).toBe(code);
  });
});

describe('formatCode', () => {
  it('should put the prefix in front', () => {
    expect(formatCode('7K2QX', 'H')).toBe('H-7K2QX');
  });
});
