// Doubles of the two photo ports: files stay in memory, and an upload is accepted
// if it starts with "image". Not part of the build.
import { Readable } from 'node:stream';
import type { TestAppOptions } from '../../../test/app.js';
import { AppError } from '../../common/app-error.js';
import { PHOTO_PROCESSOR } from '../../common/ports/photo-processor.port.js';
import type { PhotoProcessor } from '../../common/ports/photo-processor.port.js';
import { PHOTO_STORAGE } from '../../common/ports/photo-storage.port.js';
import type { PhotoStorage } from '../../common/ports/photo-storage.port.js';

/** Every file the storage holds, as `key/variant`. */
export const storedFiles = new Set<string>();

export const storedKeys = () => new Set([...storedFiles].map((file) => file.split('/')[0]!));

const storage: PhotoStorage = {
  put(storageKey, variant) {
    storedFiles.add(`${storageKey}/${variant}`);
    return Promise.resolve();
  },
  get: () => Promise.resolve(Readable.from([])),
  delete(storageKey) {
    for (const file of storedFiles) {
      if (file.startsWith(`${storageKey}/`)) storedFiles.delete(file);
    }
    return Promise.resolve();
  },
  urlFor: (photoId, variant, { signed }) => `/api/media/${photoId}/${variant}?signed=${signed}`,
};

const processor: PhotoProcessor = {
  process(upload) {
    if (!upload.toString().startsWith('image')) {
      return Promise.reject(new AppError('UNSUPPORTED_MEDIA', 415));
    }
    return Promise.resolve({
      variants: { original: upload, medium: upload, thumb: upload },
      width: 1600,
      height: 1200,
    });
  },
};

/** Options of `createTestApp` that replace the real storage and processor. */
export const fakePhotos = {
  overrides: [
    [PHOTO_STORAGE, storage],
    [PHOTO_PROCESSOR, processor],
  ],
} satisfies TestAppOptions;
