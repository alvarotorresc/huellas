import { Module } from '@nestjs/common';
import { ExpiredRecordsClock } from './expired-records.clock.js';

@Module({ providers: [ExpiredRecordsClock] })
export class RetentionModule {}
