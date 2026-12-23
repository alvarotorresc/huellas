import { Module } from '@nestjs/common';
import { DiscoveryModule } from '@nestjs/core';
import { ClockScheduler } from './clock-scheduler.js';

@Module({
  imports: [DiscoveryModule],
  providers: [ClockScheduler],
})
export class ClocksModule {}
