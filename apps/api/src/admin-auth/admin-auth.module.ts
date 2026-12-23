import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { MailModule } from '../mail/mail.module.js';
import { AdminGuard } from './admin.guard.js';
import { SecondFactorController } from './second-factor.controller.js';
import { SecondFactorService } from './second-factor.service.js';

@Module({
  imports: [MailModule],
  controllers: [SecondFactorController],
  providers: [SecondFactorService, { provide: APP_GUARD, useClass: AdminGuard }],
})
export class AdminAuthModule {}
