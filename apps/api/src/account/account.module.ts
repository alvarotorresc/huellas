import { Module } from '@nestjs/common';
import { DiscoveryModule } from '@nestjs/core';
import { AccountController } from './account.controller.js';
import { AccountService } from './account.service.js';

@Module({
  imports: [DiscoveryModule],
  controllers: [AccountController],
  providers: [AccountService],
})
export class AccountModule {}
