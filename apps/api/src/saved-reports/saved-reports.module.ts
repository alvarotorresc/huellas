import { Module } from '@nestjs/common';
import { SavedReportsErasureStep } from './saved-reports-erasure.step.js';
import { SavedReportsController } from './saved-reports.controller.js';
import { SavedReportsService } from './saved-reports.service.js';

@Module({
  controllers: [SavedReportsController],
  providers: [SavedReportsService, SavedReportsErasureStep],
})
export class SavedReportsModule {}
