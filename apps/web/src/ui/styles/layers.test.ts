import { globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ui = join(import.meta.dirname, '..');
const read = (name: string) => readFileSync(join(ui, name), 'utf8');

/** The pieces that take a class from whoever places them. */
const placed = globSync('*.tsx', { cwd: ui })
  .filter((name) => !name.endsWith('.test.tsx') && /\bclassName\?: string/.test(read(name)))
  .map((name) => name.replace('.tsx', '.module.css'));

/** Inside a layer goes everything: what is left out would win over whoever places it. */
const layered = (css: string, layer: string) =>
  new RegExp(
    String.raw`^(/\*[\s\S]*?\*/\s*)?@layer base, pieces;\s*@layer ${layer} \{\n[\s\S]*?\n\}\s*$`,
  ).test(css);

describe('the layers of the styles', () => {
  it('should find the pieces', () => {
    expect(placed).toContain('Photo.module.css');
    expect(placed).toContain('Button.module.css');
  });

  // Two rules of the same weight would be settled by the order in which the pages were opened.
  it.each(placed)('should let whoever places it have the last word: %s', (name) => {
    expect(layered(read(name), 'pieces')).toBe(true);
  });

  it('should keep the bare elements under the pieces', () => {
    expect(layered(read('styles/base.css'), 'base')).toBe(true);
  });
});
