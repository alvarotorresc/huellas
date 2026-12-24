import { randomUUID } from 'node:crypto';
import { mkdir, open, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Readable } from 'node:stream';
import { AppError } from '../common/app-error.js';
import type { PhotoStorage, PhotoVariant } from '../common/ports/photo-storage.port.js';
import { mediaUrl } from './media-url.js';

export const PHOTO_VARIANTS = ['original', 'medium', 'thumb'] as const;

const STORAGE_KEY = /^[0-9a-f]{32}$/;
/** Files being written, so that a reader never sees half of one. */
const TEMPORARY = '.tmp';

export function isPhotoVariant(value: string): value is PhotoVariant {
  return (PHOTO_VARIANTS as readonly string[]).includes(value);
}

export interface StoredKey {
  storageKey: string;
  modifiedAt: Date;
}

/** Photos on a local disk, one folder for each storage key. */
export class DiskPhotoStorage implements PhotoStorage {
  constructor(
    private readonly root: string,
    private readonly urlSecret: string,
  ) {}

  async put(storageKey: string, variant: PhotoVariant, data: Buffer): Promise<void> {
    const path = this.pathOf(storageKey, variant);
    const temporary = join(this.root, TEMPORARY, randomUUID());
    await mkdir(join(this.root, TEMPORARY), { recursive: true });
    await mkdir(this.folderOf(storageKey), { recursive: true });
    try {
      await writeFile(temporary, data, { flag: 'wx' });
      await rename(temporary, path);
    } finally {
      await rm(temporary, { force: true });
    }
  }

  async get(storageKey: string, variant: PhotoVariant): Promise<Readable> {
    const path = this.pathOf(storageKey, variant);
    try {
      const file = await open(path);
      return file.createReadStream();
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') throw new AppError('NOT_FOUND', 404);
      throw error;
    }
  }

  async delete(storageKey: string): Promise<void> {
    await rm(this.folderOf(storageKey), { recursive: true, force: true });
  }

  urlFor(photoId: string, variant: PhotoVariant, options: { signed: boolean }): string {
    return mediaUrl(this.urlSecret, photoId, variant, options);
  }

  /** Every key that has files, for the clean-up of the ones no row uses. */
  async *storedKeys(): AsyncGenerator<StoredKey> {
    for (const shard of await this.list(this.root)) {
      if (shard === TEMPORARY) continue;
      for (const storageKey of await this.list(join(this.root, shard))) {
        if (!STORAGE_KEY.test(storageKey)) continue;
        const folder = await stat(this.folderOf(storageKey)).catch(() => undefined);
        if (folder) yield { storageKey, modifiedAt: folder.mtime };
      }
    }
  }

  /** Removes what a process that died while writing left behind. */
  async deleteTemporaryFiles(olderThan: Date): Promise<void> {
    for (const name of await this.list(join(this.root, TEMPORARY))) {
      const path = join(this.root, TEMPORARY, name);
      const file = await stat(path).catch(() => undefined);
      if (file && file.mtime < olderThan) await rm(path, { force: true });
    }
  }

  private async list(folder: string): Promise<string[]> {
    try {
      return await readdir(folder);
    } catch (error) {
      const { code } = error as NodeJS.ErrnoException;
      if (code === 'ENOENT' || code === 'ENOTDIR') return [];
      throw error;
    }
  }

  // The key and the variant are checked before they become part of a path, so that
  // no value can reach outside the folder of the photos.
  private folderOf(storageKey: string): string {
    if (!STORAGE_KEY.test(storageKey)) throw new Error('Invalid storage key');
    return join(this.root, storageKey.slice(0, 2), storageKey);
  }

  private pathOf(storageKey: string, variant: PhotoVariant): string {
    if (!isPhotoVariant(variant)) throw new Error('Invalid photo variant');
    return join(this.folderOf(storageKey), `${variant}.webp`);
  }
}
