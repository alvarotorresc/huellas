import { createHash, randomBytes } from 'node:crypto';
import { limits } from '@huellas/shared';
import type { PhotoDto, PhotoUpdate } from '@huellas/shared';
import { Inject, Injectable } from '@nestjs/common';
import { AppError } from '../common/app-error.js';
import { PHOTO_PROCESSOR } from '../common/ports/photo-processor.port.js';
import type { PhotoProcessor, ProcessedPhoto } from '../common/ports/photo-processor.port.js';
import { PHOTO_STORAGE } from '../common/ports/photo-storage.port.js';
import type { PhotoStorage, PhotoVariant } from '../common/ports/photo-storage.port.js';
import type { Tx } from '../common/ports/tx.js';
import { PrismaService } from '../database/prisma.service.js';
import { IdempotencyService } from '../idempotency/index.js';
import { removePhotos } from './animal-records.js';
import { OwnedAnimals } from './owned-animals.js';

export interface PhotoUpload {
  file: Buffer;
  focalX: number;
  focalY: number;
}

@Injectable()
export class AnimalPhotosService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly idempotency: IdempotencyService,
    private readonly owned: OwnedAnimals,
    @Inject(PHOTO_PROCESSOR) private readonly processor: PhotoProcessor,
    @Inject(PHOTO_STORAGE) private readonly storage: PhotoStorage,
  ) {}

  async add(userId: string, animalId: string, key: string, upload: PhotoUpload): Promise<PhotoDto> {
    const { file, focalX, focalY } = upload;
    // Whose animal it is comes before reading anything they sent.
    await this.owned.get(userId, animalId);
    const processed = await this.processor.process(file);
    const storageKey = randomBytes(16).toString('hex');

    let used = false;
    try {
      // Files first: a row never points to a file that is not there.
      await this.store(storageKey, processed);
      const body = { sha256: createHash('sha256').update(file).digest('hex'), focalX, focalY };
      const { resourceId, replayed } = await this.idempotency.once(
        { scope: `POST /animals/${animalId}/photos:${userId}`, key, body },
        async (tx) => {
          await this.owned.lock(tx, userId, animalId);
          const { id } = await tx.photo.create({
            data: {
              animalId,
              position: await this.freePosition(tx, animalId),
              storageKey,
              width: processed.width,
              height: processed.height,
              byteSize: processed.variants.original.length,
              focalX,
              focalY,
            },
            select: { id: true },
          });
          return id;
        },
      );
      used = !replayed;
      return await this.view(userId, animalId, resourceId);
    } finally {
      // A refused upload, or a repeated one, leaves its files without a row.
      if (!used) await this.owned.deleteUnusedFiles([storageKey]);
    }
  }

  async update(
    userId: string,
    animalId: string,
    photoId: string,
    { position, focal }: PhotoUpdate,
  ): Promise<PhotoDto> {
    await this.prisma.$transaction(async (tx) => {
      const photo = await this.find(tx, userId, animalId, photoId);
      if (focal) {
        await tx.photo.update({
          where: { id: photoId },
          data: { focalX: focal.x, focalY: focal.y },
        });
      }
      if (position !== undefined && position !== photo.position) {
        await this.move(tx, animalId, photoId, position);
      }
    });
    return this.view(userId, animalId, photoId);
  }

  async delete(userId: string, animalId: string, photoId: string): Promise<void> {
    const storageKeys = await this.prisma.$transaction(async (tx) => {
      await this.find(tx, userId, animalId, photoId);
      return removePhotos(tx, { id: photoId });
    });
    await this.owned.deleteUnusedFiles(storageKeys);
  }

  private async store(storageKey: string, { variants }: ProcessedPhoto): Promise<void> {
    for (const [variant, data] of Object.entries(variants)) {
      await this.storage.put(storageKey, variant as PhotoVariant, data);
    }
  }

  private async find(tx: Tx, userId: string, animalId: string, photoId: string) {
    await this.owned.lock(tx, userId, animalId);
    const photo = await tx.photo.findFirst({ where: { id: photoId, animalId } });
    if (!photo) throw new AppError('NOT_FOUND', 404);
    return photo;
  }

  private async view(userId: string, animalId: string, photoId: string): Promise<PhotoDto> {
    const photo = await this.prisma.photo.findFirst({
      where: { id: photoId, animalId, animal: { owners: { some: { userId } } } },
    });
    if (!photo) throw new AppError('NOT_FOUND', 404);
    return this.owned.photo(photo);
  }

  private async freePosition(tx: Tx, animalId: string): Promise<number> {
    const taken = await tx.photo.findMany({ where: { animalId }, select: { position: true } });
    for (let position = 1; position <= limits.photosPerAnimal; position += 1) {
      if (!taken.some((photo) => photo.position === position)) return position;
    }
    throw new AppError('PHOTO_LIMIT_REACHED', 409);
  }

  /** Swaps with whoever holds the position: both rows are written again. */
  private async move(tx: Tx, animalId: string, photoId: string, position: number): Promise<void> {
    const where = { animalId, OR: [{ id: photoId }, { position }] };
    const rows = await tx.photo.findMany({ where });
    const previous = rows.find((row) => row.id === photoId)!.position;
    await tx.photo.deleteMany({ where });
    await tx.photo.createMany({
      data: rows.map((row) => ({ ...row, position: row.id === photoId ? position : previous })),
    });
  }
}
