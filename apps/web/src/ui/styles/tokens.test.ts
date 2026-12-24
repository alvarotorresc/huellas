import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (name: string) => readFileSync(join(import.meta.dirname, name), 'utf8');
const css = read('tokens.css');
const base = read('base.css');

/** `[light, dark]` of a colour token, following `var()` references. */
function colors(name: string, from = css): [string, string] {
  const value = new RegExp(`--color-${name}:\\s*([^;]+);`).exec(from)?.[1]?.trim() ?? '';
  const reference = /^var\(--color-([\w-]+)\)$/.exec(value)?.[1];
  if (reference) return colors(reference);
  const pair = /^light-dark\((#\w{6}), (#\w{6})\)$/.exec(value);
  if (pair) return [pair[1]!, pair[2]!];
  if (/^#\w{6}$/.test(value)) return [value, value];
  throw new Error(`--color-${name} is not a colour: ${value}`);
}

function luminance(hex: string): number {
  const channel = (i: number) => {
    const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

function contrast(a: string, b: string): number {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (high + 0.05) / (low + 0.05);
}

const GROUNDS = ['background', 'tint', 'warm', 'surface', 'soft', 'field', 'floating'];
const TONES = ['coral', 'ruby', 'blue', 'amber', 'green'];

// Text needs 4.5 (WCAG AA); the edge of a control needs 3.
const TEXT = [
  ...GROUNDS.flatMap((ground) => [
    ['text', ground],
    ['text-muted', ground],
    ['heading', ground],
  ]),
  ['on-action', 'action'],
  ['on-action', 'action-pressed'],
  ['on-strong', 'strong'],
  ['on-lost', 'lost'],
  ['on-found', 'found'],
  ['on-seen', 'seen'],
  ['on-home', 'home'],
  ['home-heading', 'home-ground'],
  ['text', 'home-ground'],
  ['text', 'home-soft'],
  ['green-ink', 'home-soft'],
  ['error', 'background'],
  ['error', 'surface'],
  ['error', 'warm'],
  ...TONES.flatMap((tone) => [
    [`${tone}-ink`, `${tone}-soft`],
    ['text', `${tone}-soft`],
    ['heading', `${tone}-soft`],
  ]),
] as [string, string][];

describe.each([
  ['light', 0],
  ['dark', 1],
] as const)('contrast in the %s theme', (_theme, side) => {
  it.each(TEXT)('%s on %s should be readable', (text, ground) => {
    expect(contrast(colors(text)[side], colors(ground)[side])).toBeGreaterThanOrEqual(4.5);
  });

  it.each(['background', 'tint', 'warm', 'surface', 'field'])(
    'the edge of a control should show on %s',
    (ground) => {
      expect(contrast(colors('border')[side], colors(ground)[side])).toBeGreaterThanOrEqual(3);
    },
  );

  it.each(['tint', 'warm', 'home'])('a card on a %s band should be readable', (band) => {
    const rules = base.slice(base.indexOf(`[data-surface='${band}']`)).split('}')[0]!;
    const card = colors('surface', rules)[side];
    const muted = colors('text-muted', band === 'home' ? rules : css)[side];

    expect(contrast(colors('text')[side], card)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(muted, card)).toBeGreaterThanOrEqual(4.5);
  });
});
