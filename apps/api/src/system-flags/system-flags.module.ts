import { Global, Module } from '@nestjs/common';
import { SPEND } from '../common/ports/spend.port.js';
import { ENV } from '../config/env.js';
import type { Env } from '../config/env.js';
import { MailModule } from '../mail/mail.module.js';
import { parsePhotosConfig } from '../photos/photos.config.js';
import { SignupReopeningClock } from './signup-reopening.clock.js';
import { SignupsService } from './signups.service.js';
import { DISK_PROBE, diskProbe, parseMailDailyCap } from './spend.config.js';
import { MAIL_DAILY_CAP, SpendService } from './spend.service.js';
import { AdminSwitchesController, StatusController } from './switches.controller.js';

// Global: photos, reports, mail and the purge ask how much room is left.
@Global()
@Module({
  imports: [MailModule],
  controllers: [StatusController, AdminSwitchesController],
  providers: [
    { provide: MAIL_DAILY_CAP, useFactory: () => parseMailDailyCap(process.env) },
    {
      provide: DISK_PROBE,
      inject: [ENV],
      useFactory: (env: Env) => diskProbe(parsePhotosConfig(process.env, env.NODE_ENV).directory),
    },
    SpendService,
    { provide: SPEND, useExisting: SpendService },
    SignupsService,
    SignupReopeningClock,
  ],
  exports: [SPEND],
})
export class SystemFlagsModule {}
