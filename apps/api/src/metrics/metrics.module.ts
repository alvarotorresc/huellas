import { Module } from '@nestjs/common';
import { MetricsController } from './metrics.controller.js';
import { MetricsService } from './metrics.service.js';
import { SignupStartsClock } from './signup-starts.clock.js';

@Module({ controllers: [MetricsController], providers: [MetricsService, SignupStartsClock] })
export class MetricsModule {}
