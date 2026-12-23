import { Module } from '@nestjs/common';
import { AlertZonesController } from './alert-zones.controller.js';
import { AlertZonesService } from './alert-zones.service.js';
import { ZonesErasureStep } from './zones-erasure.step.js';

@Module({
  controllers: [AlertZonesController],
  providers: [AlertZonesService, ZonesErasureStep],
})
export class ZonesModule {}
