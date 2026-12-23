import { Module } from '@nestjs/common';
import { MailModule } from '../mail/mail.module.js';
import { AdminCasesController } from './admin-cases.controller.js';
import { AdminMailClock } from './admin-mail.clock.js';
import { CaseReading } from './case-reading.service.js';
import { ComplaintsController } from './complaints.controller.js';
import { CustodyReview } from './custody-review.js';
import { ComplaintIntakeService } from './intake.service.js';
import { CaseQueue } from './queue.service.js';
import { CaseResolution } from './resolve.service.js';
import { Takedown } from './takedown.service.js';

@Module({
  imports: [MailModule],
  controllers: [ComplaintsController, AdminCasesController],
  providers: [
    ComplaintIntakeService,
    CaseQueue,
    CaseReading,
    CaseResolution,
    Takedown,
    CustodyReview,
    AdminMailClock,
  ],
})
export class ComplaintsModule {}
