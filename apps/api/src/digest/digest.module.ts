import { Module } from '@nestjs/common';
import { ZonesModule } from '../zones/zones.module.js';
import { DigestController } from './digest.controller.js';
import { DigestService } from './digest.service.js';
import { ZoneAlertLoop } from './zone-alerts.loop.js';
import { ZoneDelivery } from './zone-delivery.js';

@Module({
  imports: [ZonesModule],
  controllers: [DigestController],
  providers: [DigestService, ZoneDelivery, ZoneAlertLoop],
})
export class DigestModule {}
