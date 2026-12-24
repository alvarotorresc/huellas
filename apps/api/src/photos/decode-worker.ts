// Runs in its own process, one per upload: whatever a hostile image does to the
// decoder, only this process dies. It must stay runnable on its own, so it imports
// nothing of the application.
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import type { Sharp } from 'sharp';

export interface DecodeJob {
  image: Uint8Array;
  type: 'jpeg' | 'png' | 'webp';
  maxPixels: number;
  maxMemoryBytes: number;
  /** Smaller files, for when the disk is filling up. */
  compact?: boolean;
}

export type DecodeResult =
  | {
      ok: true;
      original: Uint8Array;
      medium: Uint8Array;
      thumb: Uint8Array;
      width: number;
      height: number;
    }
  | { ok: false; reason: string };

export async function decode({
  image,
  type,
  maxPixels,
  compact = false,
}: DecodeJob): Promise<DecodeResult> {
  // Nothing but these three decoders is ever reachable, whatever the bytes claim.
  sharp.block({ operation: ['VipsForeignLoad'] });
  sharp.unblock({
    operation: [
      'VipsForeignLoadJpegBuffer',
      'VipsForeignLoadPngBuffer',
      'VipsForeignLoadWebpBuffer',
    ],
  });
  sharp.cache(false);
  sharp.concurrency(1);

  const options = { limitInputPixels: maxPixels, failOn: 'error', sequentialRead: true } as const;
  // Reads the header only.
  const header = await sharp(image, options).metadata();
  if (header.format !== type) return { ok: false, reason: 'format' };
  if (header.width * header.height > maxPixels) return { ok: false, reason: 'pixels' };

  // The output carries no metadata at all: none is copied from the input. The
  // rotation that the camera noted is applied to the pixels first.
  const shrink = (input: Sharp, side: number) =>
    input.resize({ width: side, height: side, fit: 'inside', withoutEnlargement: true });

  const side = compact ? 1200 : 1600;
  const quality = compact ? 65 : 80;
  const original = await shrink(sharp(image, options).autoOrient(), side)
    .webp({ quality })
    .toBuffer({ resolveWithObject: true });
  const medium = await shrink(sharp(original.data), 800).webp({ quality }).toBuffer();
  const thumb = await shrink(sharp(original.data), 320)
    .webp({ quality: quality - 5 })
    .toBuffer();

  return {
    ok: true,
    original: original.data,
    medium,
    thumb,
    width: original.info.width,
    height: original.info.height,
  };
}

// Only as the process started for one upload; tests import `decode` to call it.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.once('message', (job: DecodeJob) => {
    // The decoder allocates outside the JavaScript heap, so the whole process is watched.
    setInterval(() => {
      if (process.memoryUsage.rss() > job.maxMemoryBytes) process.exit(2);
    }, 5);

    void decode(job)
      .catch((): DecodeResult => ({ ok: false, reason: 'decode' }))
      .then((result) => process.send!(result, () => process.exit(0)));
  });
}
