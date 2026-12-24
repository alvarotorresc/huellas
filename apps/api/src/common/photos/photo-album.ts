// The photos of something that only one person may change: an animal profile or a
// lost report. Uploading, reordering and removing them work the same for both.
import { createHash, randomBytes } from 'node:crypto';
import type { PhotoDto, PhotoUpdate } from '@huellas/shared';
import { Inject, Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service.js';
import { IdempotencyService } from '../../idempotency/index.js';
import { AppError } from '../app-error.js';
import { PHOTO_PROCESSOR } from '../ports/photo-processor.port.js';
import type { PhotoProcessor, ProcessedPhoto } from '../ports/photo-processor.port.js';
import { PHOTO_STORAGE } from '../ports/photo-storage.port.js';
import type { PhotoStorage, PhotoVariant } from '../ports/photo-storage.port.js';
import type { Tx } from '../ports/tx.js';
import { StorageAllowance } from '../storage-allowance.js';
import type { Holder } from '../storage-allowance.js';
import { toPhotoDto } from './photo-dto.js';
import { deleteUnusedFiles, removePhotos } from './photo-rows.js';

export interface PhotoUpload {
  file: Buffer;
  focalX: number;
  focalY: number;
}

export interface Album {
  owner: { animalId: string } | { lostReportId: string };
  /** Throws unless the person may change these photos, and holds the row until the commit. */
  lock: (tx: Tx) => Promise<unknown>;
  /** Route, owner and person: what an idempotency key belongs to. */
  scope: string;
  max: number;
  /** Whose disk it is. */
  holder: Holder;
}

@Injectable()
export class PhotoAlbum {
  constructor(
    private readonly prisma: PrismaService,
    private readonly idempotency: IdempotencyService,
    private readonly allowance: StorageAllowance,
    @Inject(PHOTO_PROCESSOR) private readonly processor: PhotoProcessor,
    @Inject(PHOTO_STORAGE) private readonly storage: PhotoStorage,
  ) {}

  async add(album: Album, key: string, upload: PhotoUpload): Promise<PhotoDto> {
    // Whose album it is comes before reading anything they sent.
    await this.prisma.$transaction((tx) => album.lock(tx));
    const attempt = { scope: album.scope, key };
    const spent = await this.allowance.spendPhoto(album.holder, attempt);
    const storageKey = randomBytes(16).toString('hex');
    let used = false;
    try {
      const { resourceId } = await this.allowance.use(spent, async () => {
        const made = await this.insert(album, key, storageKey, upload);
        used = !made.replayed;
        return made;
      });
      return await this.view(album, resourceId);
    } finally {
      // A refused upload, or a repeated one, leaves its files without a row.
      if (!used) await deleteUnusedFiles(this.prisma, this.storage, [storageKey]);
    }
  }

  private async insert(album: Album, key: string, storageKey: string, upload: PhotoUpload) {
    const { file, focalX, focalY } = upload;
    const processed = await this.processor.process(file);
    // Files first: a row never points to a file that is not there.
    await this.store(storageKey, processed);
    const body = { sha256: createHash('sha256').update(file).digest('hex'), focalX, focalY };
    return this.idempotency.once({ scope: album.scope, key, body }, async (tx) => {
      await album.lock(tx);
      const firstOfLoss =
        'lostReportId' in album.owner && (await tx.photo.count({ where: album.owner })) === 0;
      await this.allowance.assertRoomForPhoto(tx, album.holder, { sightings: !firstOfLoss });
      const { id } = await tx.photo.create({
        data: {
          ...album.owner,
          position: await this.freePosition(tx, album),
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
    });
  }

  async update(album: Album, photoId: string, { position, focal }: PhotoUpdate): Promise<PhotoDto> {
    await this.prisma.$transaction(async (tx) => {
      const photo = await this.find(tx, album, photoId);
      if (focal) {
        await tx.photo.update({
          where: { id: photoId },
          data: { focalX: focal.x, focalY: focal.y },
        });
      }
      if (position !== undefined && position !== photo.position) {
        await this.move(tx, album, photoId, position);
      }
    });
    return this.view(album, photoId);
  }

  /** `check` runs after the removal and may refuse it. */
  async delete(album: Album, photoId: string, check?: (tx: Tx) => Promise<void>): Promise<void> {
    const storageKeys = await this.prisma.$transaction(async (tx) => {
      await this.find(tx, album, photoId);
      const removed = await removePhotos(tx, { id: photoId });
      await check?.(tx);
      return removed;
    });
    await deleteUnusedFiles(this.prisma, this.storage, storageKeys);
  }

  private async store(storageKey: string, { variants }: ProcessedPhoto): Promise<void> {
    for (const [variant, data] of Object.entries(variants)) {
      await this.storage.put(storageKey, variant as PhotoVariant, data);
    }
  }

  private async find(tx: Tx, album: Album, photoId: string) {
    await album.lock(tx);
    const photo = await tx.photo.findFirst({ where: { id: photoId, ...album.owner } });
    if (!photo) throw new AppError('NOT_FOUND', 404);
    return photo;
  }

  private async view(album: Album, photoId: string): Promise<PhotoDto> {
    const photo = await this.prisma.photo.findFirst({ where: { id: photoId, ...album.owner } });
    if (!photo) throw new AppError('NOT_FOUND', 404);
    return toPhotoDto(photo, this.storage, { signed: true });
  }

  private async freePosition(tx: Tx, { owner, max }: Album): Promise<number> {
    const taken = await tx.photo.findMany({ where: owner, select: { position: true } });
    for (let position = 1; position <= max; position += 1) {
      if (!taken.some((photo) => photo.position === position)) return position;
    }
    throw new AppError('PHOTO_LIMIT_REACHED', 409);
  }

  /** Swaps with whoever holds the position: both rows are written again. */
  private async move(tx: Tx, { owner }: Album, photoId: string, position: number): Promise<void> {
    const where = { ...owner, OR: [{ id: photoId }, { position }] };
    const rows = await tx.photo.findMany({ where });
    const previous = rows.find((row) => row.id === photoId)!.position;
    await tx.photo.deleteMany({ where });
    await tx.photo.createMany({
      data: rows.map((row) => ({ ...row, position: row.id === photoId ? position : previous })),
    });
  }
}
