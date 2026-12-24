import { Module } from '@nestjs/common';
import { PhotoAlbum } from '../common/photos/photo-album.js';
import { StorageAllowance } from '../common/storage-allowance.js';
import { PublicModule } from '../public/public.module.js';
import {
  CloseReportsErasureStep,
  AnonymizeReportsErasureStep,
} from './lost-reports-erasure.steps.js';
import { LostReportsController } from './lost-reports.controller.js';
import { OwnedReports } from './owned-reports.js';
import { OwnerPhoneService } from './owner-phone.service.js';
import { ReportArchiveClock } from './report-archive.clock.js';
import { ReportArchiving } from './report-archiving.js';
import { ReportDraftsService } from './report-drafts.service.js';
import { ReportEditsService } from './report-edits.service.js';
import { ReportEnding } from './report-ending.js';
import { ReportLifecycleService } from './report-lifecycle.service.js';
import { ReportLinksService } from './report-links.service.js';
import { ReportPhotosService } from './report-photos.service.js';
import { ReportReminderClock } from './report-reminder.clock.js';
import { ReportLinksController, ReportRenewalController } from './report-renewal.controller.js';
import { ReportRenewalService } from './report-renewal.service.js';
import { ReportScoring } from './report-scoring.js';

@Module({
  imports: [PublicModule],
  controllers: [LostReportsController, ReportRenewalController, ReportLinksController],
  providers: [
    StorageAllowance,
    PhotoAlbum,
    OwnedReports,
    OwnerPhoneService,
    ReportDraftsService,
    ReportEditsService,
    ReportEnding,
    ReportLifecycleService,
    ReportPhotosService,
    ReportScoring,
    ReportArchiving,
    ReportRenewalService,
    ReportLinksService,
    ReportReminderClock,
    ReportArchiveClock,
    CloseReportsErasureStep,
    AnonymizeReportsErasureStep,
  ],
})
export class LostReportsModule {}
