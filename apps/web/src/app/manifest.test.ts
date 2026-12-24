// @vitest-environment node
import { join } from 'node:path';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import manifest from './manifest';

const web = join(import.meta.dirname, '../..');

describe('the icons', () => {
  it('should be there, as large as the manifest says, one of them to be cut', async () => {
    const icons = manifest().icons!;

    for (const { src, sizes } of icons) {
      const { width, height } = await sharp(join(web, 'public', src)).metadata();
      expect(`${width}x${height}`).toBe(sizes);
    }
    expect(icons.map(({ purpose }) => purpose)).toContain('maskable');
  });

  it.each([
    ['icon1.png', 16],
    ['icon2.png', 48],
    ['apple-icon.png', 180],
  ])('should have %s for the browsers that do not draw the SVG', async (file, side) => {
    await expect(sharp(join(web, 'src/app', file)).metadata()).resolves.toMatchObject({
      width: side,
      height: side,
    });
  });
});
