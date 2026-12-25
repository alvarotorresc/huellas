import { Module } from '@nestjs/common';
import { ClocksModule } from '../clocks/clocks.module.js';
import { DigestModule } from '../digest/digest.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { JobsWorker } from './jobs.worker.js';

@Module({
  imports: [ClocksModule, DigestModule, NotificationsModule],
  providers: [JobsWorker],
})
export class JobsModule {}
