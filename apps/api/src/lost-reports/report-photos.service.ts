import { limits } from '@huellas/shared';
import type { PhotoDto, PhotoUpdate } from '@huellas/shared';
import { Injectable } from '@nestjs/common';
import { AppError } from '../common/app-error.js';
import { PhotoAlbum } from '../common/photos/photo-album.js';
import type { Album, PhotoUpload } from '../common/photos/photo-album.js';
import { OwnedReports } from './owned-reports.js';
import { assertEditable } from './report-rules.js';

@Injectable()
export class ReportPhotosService {
  constructor(
    private readonly album: PhotoAlbum,
    private readonly owned: OwnedReports,
  ) {}

  add(userId: string, reportId: string, key: string, upload: PhotoUpload): Promise<PhotoDto> {
    return this.album.add(this.albumOf(userId, reportId), key, upload);
  }

  update(
    userId: string,
    reportId: string,
    photoId: string,
    changes: PhotoUpdate,
  ): Promise<PhotoDto> {
    return this.album.update(this.albumOf(userId, reportId), photoId, changes);
  }

  /** An open report keeps at least one. */
  delete(userId: string, reportId: string, photoId: string): Promise<void> {
    return this.album.delete(this.albumOf(userId, reportId), photoId, async (tx) => {
      const report = await tx.lostReport.findUniqueOrThrow({
        where: { id: reportId },
        include: { photos: { select: { id: true } } },
      });
      if (report.status === 'OPEN' && report.photos.length === 0) {
        throw new AppError('REPORT_INCOMPLETE', 409, [{ field: 'photos', code: 'required' }]);
      }
    });
  }

  private albumOf(userId: string, reportId: string): Album {
    return {
      owner: { lostReportId: reportId },
      lock: async (tx) => assertEditable((await this.owned.lock(tx, userId, reportId)).status),
      scope: `POST /lost-reports/${reportId}/photos:${userId}`,
      max: limits.photosPerReport,
    };
  }
}
