// The single photo of a sighting: files are written before their row, so that a
// row never points to a file that is not there, and removed once no row uses them.
import { randomBytes } from 'node:crypto';
import type { PhotoDto } from '@huellas/shared';
import { Inject, Injectable } from '@nestjs/common';
import { toPhotoDto } from '../common/photos/photo-dto.js';
import { deleteUnusedFiles, removePhotos } from '../common/photos/photo-rows.js';
import { PHOTO_PROCESSOR } from '../common/ports/photo-processor.port.js';
import type { PhotoProcessor } from '../common/ports/photo-processor.port.js';
import { PHOTO_STORAGE } from '../common/ports/photo-storage.port.js';
import type { PhotoStorage, PhotoVariant } from '../common/ports/photo-storage.port.js';
import type { Tx } from '../common/ports/tx.js';
import { PrismaService } from '../database/prisma.service.js';
import type { Photo } from '../generated/prisma/client.js';

export interface PhotoUpload {
  file: Buffer;
  focalX: number;
  focalY: number;
  /** Shown blurred until the viewer asks to see it. */
  sensitive: boolean;
}

/** A photo whose files are stored and whose row is still to be written. */
export type StoredPhoto = Awaited<ReturnType<SightingPhotos['store']>>;

@Injectable()
export class SightingPhotos {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(PHOTO_PROCESSOR) private readonly processor: PhotoProcessor,
    @Inject(PHOTO_STORAGE) private readonly storage: PhotoStorage,
  ) {}

  /** Checks and re-encodes an upload, and stores its files. */
  async store({ file, focalX, focalY, sensitive }: PhotoUpload) {
    const { variants, width, height } = await this.processor.process(file);
    const storageKey = randomBytes(16).toString('hex');
    for (const [variant, data] of Object.entries(variants)) {
      await this.storage.put(storageKey, variant as PhotoVariant, data);
    }
    return {
      storageKey,
      width,
      height,
      byteSize: variants.original.length,
      focalX,
      focalY,
      sensitive,
    };
  }

  /** Puts the photo in the sighting, returning the files of the one it replaces. */
  async attach(tx: Tx, sightingId: string, photo: StoredPhoto): Promise<string[]> {
    const replaced = await this.detach(tx, sightingId);
    await tx.photo.create({ data: { sightingId, position: 1, ...photo } });
    return replaced;
  }

  detach(tx: Tx, sightingId: string): Promise<string[]> {
    return removePhotos(tx, { sightingId });
  }

  /** Removes the files that no row uses any more. Call it after the commit. */
  discard(storageKeys: string[]): Promise<void> {
    return deleteUnusedFiles(this.prisma, this.storage, storageKeys);
  }

  view(photo: Photo, { signed }: { signed: boolean }): PhotoDto {
    return toPhotoDto(photo, this.storage, { signed });
  }
}
