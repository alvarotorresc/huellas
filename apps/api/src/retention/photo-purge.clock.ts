// The photos of what was archived or closed long ago are deleted, sooner when the
// disk is filling up. The record of what happened stays, and so does the profile of an
// animal, which has photos of its own.
import { Inject, Injectable } from '@nestjs/common';
import { deleteUnusedFiles, removePhotos } from '../common/photos/photo-rows.js';
import { ClockProvider } from '../common/ports/clock.port.js';
import type { Clock } from '../common/ports/clock.port.js';
import { PHOTO_STORAGE } from '../common/ports/photo-storage.port.js';
import type { PhotoStorage } from '../common/ports/photo-storage.port.js';
import { SPEND } from '../common/ports/spend.port.js';
import type { Spend } from '../common/ports/spend.port.js';
import { PrismaService } from '../database/prisma.service.js';
import { monthsBefore } from './months.js';
import { RETENTION } from './periods.js';

@ClockProvider()
@Injectable()
export class PhotoPurgeClock implements Clock {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(PHOTO_STORAGE) private readonly storage: PhotoStorage,
    @Inject(SPEND) private readonly spend: Spend,
  ) {}

  async run(now: Date): Promise<void> {
    const full = (await this.spend.diskLevel()) >= 2;
    const before = monthsBefore(now, full ? RETENTION.photoMonthsWhenFull : RETENTION.photoMonths);
    const keys = await this.prisma.$transaction((tx) =>
      removePhotos(tx, {
        OR: [
          { lostReport: { status: 'ARCHIVED', archivedAt: { lt: before } } },
          { lostReport: { status: 'CLOSED', closedAt: { lt: before } } },
          { sighting: { status: 'ARCHIVED', archivedAt: { lt: before } } },
          { sighting: { status: 'CLOSED', closedAt: { lt: before } } },
        ],
      }),
    );
    await deleteUnusedFiles(this.prisma, this.storage, keys);
  }
}
