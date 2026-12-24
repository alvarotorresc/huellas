import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const css = readFileSync(join(import.meta.dirname, 'tokens.css'), 'utf8');

/** `[light, dark]` of a colour token, following `var()` references. */
function colors(name: string): [string, string] {
  const value = new RegExp(`--color-${name}:\\s*([^;]+);`).exec(css)?.[1]?.trim() ?? '';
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

// Text needs 4.5 (WCAG AA); the edge of a control needs 3.
const TEXT = [
  ['text', 'background'],
  ['text', 'surface'],
  ['text', 'soft'],
  ['text-muted', 'background'],
  ['text-muted', 'soft'],
  ['text-muted', 'surface'],
  ['on-block', 'block'],
  ['on-action', 'action'],
  ['on-action', 'action-pressed'],
  ['lost', 'background'],
  ['lost', 'surface'],
  ['on-lost', 'lost'],
  ['home', 'home-soft'],
  ['on-home', 'home'],
  ['on-toast', 'toast'],
  ['toast-action', 'toast'],
  ['on-door-lost', 'door-lost'],
  ['on-door-found', 'door-found'],
] as const;

describe.each([
  ['light', 0],
  ['dark', 1],
] as const)('contrast in the %s theme', (_theme, side) => {
  it.each(TEXT)('%s on %s should be readable', (text, ground) => {
    expect(contrast(colors(text)[side], colors(ground)[side])).toBeGreaterThanOrEqual(4.5);
  });

  it.each(['background', 'surface'])('the edge of a control should show on %s', (ground) => {
    expect(contrast(colors('border')[side], colors(ground)[side])).toBeGreaterThanOrEqual(3);
  });
});
