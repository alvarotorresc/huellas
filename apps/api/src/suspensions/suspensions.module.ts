import { Module } from '@nestjs/common';
import { SuspensionEndClock } from './suspension-end.clock.js';
import { SuspensionsController } from './suspensions.controller.js';
import { SuspensionsService } from './suspensions.service.js';

@Module({
  controllers: [SuspensionsController],
  providers: [SuspensionsService, SuspensionEndClock],
})
export class SuspensionsModule {}
