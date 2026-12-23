import { statfs } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { z } from 'zod';

/**
 * The daily ceiling of the email provider, which is a hard one. The tests share a
 * database and send more than that, so they have none unless they say.
 */
export function parseMailDailyCap(
  source: Record<string, string | undefined>,
  nodeEnv: string,
): number {
  return z.coerce
    .number()
    .int()
    .min(1)
    .default(nodeEnv === 'test' ? 1_000_000 : 300)
    .parse(source.MAIL_DAILY_CAP || undefined);
}

export const DISK_PROBE = Symbol('DiskProbe');

/** Bytes used and available in total on the disk that holds a folder. */
export type DiskProbe = () => Promise<{ used: number; capacity: number }>;

/** Of the folder, or of the nearest one above it that exists. */
export function diskProbe(folder: string): DiskProbe {
  return async () => {
    let path = resolve(folder);
    for (;;) {
      try {
        const { blocks, bfree, bavail, bsize } = await statfs(path);
        const used = (blocks - bfree) * bsize;
        return { used, capacity: used + bavail * bsize };
      } catch (error) {
        const above = dirname(path);
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT' || above === path) throw error;
        path = above;
      }
    }
  };
}
