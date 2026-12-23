// The same function the child process runs, called here to see each answer.
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { decode } from './decode-worker.js';
import { canvas, pngDeclaring } from './testing/images.js';

const limits = { maxPixels: 1_000_000, maxMemoryBytes: 512 * 1024 * 1024 };

describe('decode', () => {
  it('should re-encode an image in three sizes', async () => {
    const image = await canvas(1000, 500).png().toBuffer();

    const result = await decode({ image, type: 'png', ...limits });

    expect(result).toMatchObject({ ok: true, width: 1000, height: 500 });
    const thumb = await sharp((result as { thumb: Uint8Array }).thumb).metadata();
    expect([thumb.format, thumb.width]).toEqual(['webp', 320]);
  });

  it('should refuse an image that is not of the type it was taken for', async () => {
    const image = await canvas().png().toBuffer();

    expect(await decode({ image, type: 'jpeg', ...limits })).toEqual({
      ok: false,
      reason: 'format',
    });
  });

  it('should refuse more pixels than allowed before decoding them', async () => {
    const image = pngDeclaring(2000, 2000);

    await expect(decode({ image, type: 'png', ...limits })).rejects.toThrow('pixel limit');
  });

  it('should not let any other decoder of the library run', async () => {
    const drawing = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>');

    await expect(decode({ image: drawing, type: 'png', ...limits })).rejects.toThrow(
      'unsupported image format',
    );
  });
});
