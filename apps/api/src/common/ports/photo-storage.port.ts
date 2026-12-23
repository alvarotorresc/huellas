import type { Readable } from 'node:stream';

export const PHOTO_STORAGE = Symbol('PhotoStorage');

export type PhotoVariant = 'original' | 'medium' | 'thumb';

export interface PhotoStorage {
  put(storageKey: string, variant: PhotoVariant, data: Buffer): Promise<void>;
  get(storageKey: string, variant: PhotoVariant): Promise<Readable>;
  /** Removes every variant. Call it only when no row uses the key. */
  delete(storageKey: string): Promise<void>;
  urlFor(photoId: string, variant: PhotoVariant, options: { signed: boolean }): string;
}
