import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AdminGuard } from './admin.guard.js';
import { SecondFactorController } from './second-factor.controller.js';
import { SecondFactorService } from './second-factor.service.js';

@Module({
  controllers: [SecondFactorController],
  providers: [SecondFactorService, { provide: APP_GUARD, useClass: AdminGuard }],
})
export class AdminAuthModule {}
