import { Module } from '@nestjs/common';
import { PhotoAlbum } from '../common/photos/photo-album.js';
import { PublicModule } from '../public/public.module.js';
import {
  CloseReportsErasureStep,
  AnonymizeReportsErasureStep,
} from './lost-reports-erasure.steps.js';
import { LostReportsController } from './lost-reports.controller.js';
import { OwnedReports } from './owned-reports.js';
import { OwnerPhoneService } from './owner-phone.service.js';
import { ReportDraftsService } from './report-drafts.service.js';
import { ReportEditsService } from './report-edits.service.js';
import { ReportEnding } from './report-ending.js';
import { ReportLifecycleService } from './report-lifecycle.service.js';
import { ReportPhotosService } from './report-photos.service.js';
import { ReportScoring } from './report-scoring.js';

@Module({
  imports: [PublicModule],
  controllers: [LostReportsController],
  providers: [
    PhotoAlbum,
    OwnedReports,
    OwnerPhoneService,
    ReportDraftsService,
    ReportEditsService,
    ReportEnding,
    ReportLifecycleService,
    ReportPhotosService,
    ReportScoring,
    CloseReportsErasureStep,
    AnonymizeReportsErasureStep,
  ],
})
export class LostReportsModule {}
