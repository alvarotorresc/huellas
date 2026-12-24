import { Inject, Injectable } from '@nestjs/common';
import { ClockProvider } from '../common/ports/clock.port.js';
import type { Clock } from '../common/ports/clock.port.js';
import { PHOTO_STORAGE } from '../common/ports/photo-storage.port.js';
import { PrismaService } from '../database/prisma.service.js';
import type { DiskPhotoStorage } from './disk-photo-storage.js';

/** Files are written before their row, so a recent one may not have it yet. */
export const ORPHAN_AGE_MS = 60 * 60 * 1000;
const BATCH_SIZE = 500;

/**
 * Removes the files that no row uses: those of an upload that failed half way, and
 * those of rows deleted by whoever owned them.
 */
@ClockProvider()
@Injectable()
export class OrphanPhotosClock implements Clock {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(PHOTO_STORAGE) private readonly storage: DiskPhotoStorage,
  ) {}

  async run(now: Date): Promise<void> {
    const olderThan = new Date(now.getTime() - ORPHAN_AGE_MS);
    await this.storage.deleteTemporaryFiles(olderThan);

    let batch: string[] = [];
    for await (const { storageKey, modifiedAt } of this.storage.storedKeys()) {
      if (modifiedAt < olderThan) batch.push(storageKey);
      if (batch.length === BATCH_SIZE) {
        await this.deleteUnused(batch);
        batch = [];
      }
    }
    await this.deleteUnused(batch);
  }

  private async deleteUnused(storageKeys: string[]): Promise<void> {
    const used = await this.prisma.photo.findMany({
      where: { storageKey: { in: storageKeys } },
      select: { storageKey: true },
      distinct: ['storageKey'],
    });
    const inUse = new Set(used.map((photo) => photo.storageKey));
    for (const storageKey of storageKeys) {
      if (!inUse.has(storageKey)) await this.storage.delete(storageKey);
    }
  }
}
