import { Module } from '@nestjs/common';
import { AlertZonesController } from './alert-zones.controller.js';
import { AlertZonesService } from './alert-zones.service.js';
import { ZoneFanout } from './zone-fanout.js';
import { ZonesErasureStep } from './zones-erasure.step.js';

@Module({
  controllers: [AlertZonesController],
  providers: [AlertZonesService, ZoneFanout, ZonesErasureStep],
  exports: [ZoneFanout],
})
export class ZonesModule {}
