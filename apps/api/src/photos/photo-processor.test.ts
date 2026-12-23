import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { sniffImageType } from './image-type.js';
import { PHOTO_LIMITS, SandboxedPhotoProcessor } from './photo-processor.js';
import { GPS_MARKER, canvas, photoWithLocation, pngDeclaring } from './testing/images.js';

const processor = new SandboxedPhotoProcessor();
const unsupported = { code: 'UNSUPPORTED_MEDIA', status: 415 };

const sizesOf = async (variants: Record<string, Buffer>): Promise<Record<string, string>> =>
  Object.fromEntries<string>(
    await Promise.all(
      Object.entries(variants).map(async ([name, data]) => {
        const { format, width, height } = await sharp(data).metadata();
        return [name, `${format} ${width}x${height}`] as const;
      }),
    ),
  );

describe('SandboxedPhotoProcessor', () => {
  it('should remove the location and every other piece of metadata', async () => {
    const upload = await photoWithLocation();
    const input = await sharp(upload).metadata();
    expect(input.exif?.includes(GPS_MARKER)).toBe(true);
    expect(input.xmp?.includes(GPS_MARKER)).toBe(true);

    const { variants } = await processor.process(upload);

    for (const data of Object.values(variants)) {
      const metadata = await sharp(data).metadata();
      expect(metadata).toMatchObject({ format: 'webp', hasProfile: false });
      expect(metadata.exif).toBeUndefined();
      expect(metadata.xmp).toBeUndefined();
      expect(metadata.iptc).toBeUndefined();
      expect(metadata.icc).toBeUndefined();
      expect(metadata.orientation).toBeUndefined();
      for (const leak of [GPS_MARKER, 'GPSLatitude', 'Exif', 'xmpmeta']) {
        expect(data.includes(leak)).toBe(false);
      }
    }
  });

  it('should turn the pixels as the camera said before dropping the note', async () => {
    const red = { r: 255, g: 0, b: 0 };
    const upload = await canvas(40, 20)
      .composite([
        {
          input: { create: { width: 10, height: 20, channels: 3, background: red } },
          left: 0,
          top: 0,
        },
      ])
      .withMetadata({ orientation: 6 })
      .jpeg({ quality: 100 })
      .toBuffer();

    const { variants, width, height } = await processor.process(upload);

    expect([width, height]).toEqual([20, 40]);
    // Turned a quarter clockwise, the band on the left is now on top.
    const { data } = await sharp(variants.original).raw().toBuffer({ resolveWithObject: true });
    expect(data[0]).toBeGreaterThan(200);
    expect(data[1]).toBeLessThan(60);
  });

  it.each(['jpeg', 'png', 'webp'] as const)('should make three sizes of a %s', async (format) => {
    const upload = await canvas(2400, 1200).toFormat(format).toBuffer();

    const { variants, width, height } = await processor.process(upload);

    expect([width, height]).toEqual([1600, 800]);
    expect(await sizesOf(variants)).toEqual({
      original: 'webp 1600x800',
      medium: 'webp 800x400',
      thumb: 'webp 320x160',
    });
  });

  it('should not enlarge a small photo', async () => {
    const { variants } = await processor.process(await canvas(100, 50).png().toBuffer());

    expect(Object.values(await sizesOf(variants))).toEqual(Array(3).fill('webp 100x50'));
  });

  it('should keep only the first frame of an animation', async () => {
    const frames = await sharp(
      [await canvas(20, 20).png().toBuffer(), await canvas(20, 20).negate().png().toBuffer()],
      { join: { animated: true } },
    )
      .webp()
      .toBuffer();

    const { variants } = await processor.process(frames);

    expect((await sharp(variants.original).metadata()).pages ?? 1).toBe(1);
  });

  it('should drop whatever is appended to an image', async () => {
    const upload = Buffer.concat([
      await canvas().jpeg().toBuffer(),
      Buffer.from('<script>alert(1)</script>'),
    ]);

    const { variants } = await processor.process(upload);

    expect(variants.original.includes('<script>')).toBe(false);
  });

  it.each([
    ['a page named like a photo', Buffer.from('<!doctype html><script>x</script>')],
    ['a drawing', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>')],
    ['nothing', Buffer.alloc(0)],
    ['a program', Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03])],
  ])('should refuse %s', async (_case, upload) => {
    await expect(processor.process(upload)).rejects.toMatchObject(unsupported);
  });

  it.each(['gif', 'tiff'] as const)('should refuse a %s', async (format) => {
    const upload = await canvas().toFormat(format).toBuffer();

    await expect(processor.process(upload)).rejects.toMatchObject(unsupported);
  });

  it.each([
    ['garbage after a JPEG signature', Buffer.from([0xff, 0xd8, 0xff, 0x00, 0x01, 0x02])],
    [
      'a drawing behind a PNG signature',
      Buffer.concat([pngDeclaring(1, 1).subarray(0, 8), Buffer.from('<svg/>')]),
    ],
    ['another format inside a RIFF', Buffer.from('RIFF\0\0\0\0WEBPjunk')],
    ['an image whose data is missing', pngDeclaring(500, 500)],
  ])('should refuse %s', async (_case, upload) => {
    await expect(processor.process(upload)).rejects.toMatchObject(unsupported);
  });

  it('should refuse a truncated photo', async () => {
    const whole = await canvas(800, 600).jpeg().toBuffer();

    await expect(processor.process(whole.subarray(0, whole.length / 2))).rejects.toMatchObject(
      unsupported,
    );
  });

  it.each([
    ['declaring 20000 by 20000', () => Promise.resolve(pngDeclaring(20_000, 20_000))],
    ['declaring more than a header can hold', () => Promise.resolve(pngDeclaring(2 ** 31 - 1, 2))],
    ['of 50 megapixels in a few kilobytes', () => canvas(10_000, 5_000).png().toBuffer()],
  ])('should refuse a bomb %s', async (_case, build) => {
    const upload = await build();
    expect(upload.length).toBeLessThan(PHOTO_LIMITS.maxBytes);

    await expect(processor.process(upload)).rejects.toMatchObject(unsupported);
  });

  it('should refuse a file over the size limit before looking at it', async () => {
    const upload = Buffer.alloc(PHOTO_LIMITS.maxBytes + 1);

    await expect(processor.process(upload)).rejects.toMatchObject({
      code: 'PAYLOAD_TOO_LARGE',
      status: 413,
    });
  });

  it.each([
    ['takes too long', { timeoutMs: 1 }],
    ['needs too much memory', { maxMemoryBytes: 1024 * 1024 }],
  ])('should kill a decoder that %s and answer the same', async (_case, limit) => {
    const strict = new SandboxedPhotoProcessor({ ...PHOTO_LIMITS, ...limit });
    const upload = await canvas(4000, 3000).jpeg().toBuffer();

    await expect(strict.process(upload)).rejects.toMatchObject(unsupported);
    // The process that runs the API is unharmed.
    await expect(processor.process(upload)).resolves.toMatchObject({ width: 1600 });
  });

  it('should refuse an upload when too many are waiting, and serve again afterwards', async () => {
    const one = new SandboxedPhotoProcessor({ ...PHOTO_LIMITS, concurrency: 1, maxWaiting: 1 });
    const photo = await canvas().jpeg().toBuffer();

    const accepted = [one.process(photo), one.process(photo)];

    await expect(one.process(photo)).rejects.toMatchObject({ code: 'SERVICE_UNAVAILABLE' });
    await expect(Promise.all(accepted)).resolves.toHaveLength(2);
    await expect(one.process(photo)).resolves.toBeDefined();
  });

  it('should decode a few at a time and finish them all', async () => {
    const one = new SandboxedPhotoProcessor({ ...PHOTO_LIMITS, concurrency: 1 });
    const upload = await canvas().jpeg().toBuffer();

    const results = await Promise.allSettled([
      one.process(upload),
      one.process(Buffer.from('RIFF\0\0\0\0WEBPjunk')),
      one.process(upload),
    ]);
    const later = await one.process(upload);

    expect(results.map((result) => result.status)).toEqual(['fulfilled', 'rejected', 'fulfilled']);
    expect(later.width).toBe(64);
  });
});

describe('sniffImageType', () => {
  it.each(['jpeg', 'png', 'webp'] as const)(
    'should recognise a %s by its bytes',
    async (format) => {
      expect(sniffImageType(await canvas().toFormat(format).toBuffer())).toBe(format);
    },
  );

  it('should not take any RIFF file for a WebP', () => {
    expect(sniffImageType(Buffer.from('RIFF\0\0\0\0WAVEfmt '))).toBeNull();
  });
});
