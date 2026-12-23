import { Module } from '@nestjs/common';
import { ContactPurgeClock } from './contact-purge.clock.js';
import { ExpiredRecordsClock } from './expired-records.clock.js';
import { OldRecordsClock } from './old-records.clock.js';
import { PhotoPurgeClock } from './photo-purge.clock.js';

@Module({
  providers: [ExpiredRecordsClock, ContactPurgeClock, PhotoPurgeClock, OldRecordsClock],
})
export class RetentionModule {}
