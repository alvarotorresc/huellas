import { Global, Module } from '@nestjs/common';
import { SPEND } from '../common/ports/spend.port.js';
import { ENV } from '../config/env.js';
import type { Env } from '../config/env.js';
import { MailModule } from '../mail/mail.module.js';
import { parsePhotosConfig } from '../photos/photos.config.js';
import { SignupReopeningClock } from './signup-reopening.clock.js';
import { SignupsService } from './signups.service.js';
import {
  DISK_PROBE,
  diskProbe,
  parseMailDailyCap,
  parseSignupsPauseAt,
  SIGNUPS_PAUSE_AT,
} from './spend.config.js';
import type { DiskProbe } from './spend.config.js';
import { MAIL_DAILY_CAP, SpendService } from './spend.service.js';
import { AdminSwitchesController, StatusController } from './switches.controller.js';

// Global: photos, reports, mail and the purge ask how much room is left.
@Global()
@Module({
  imports: [MailModule],
  controllers: [StatusController, AdminSwitchesController],
  providers: [
    {
      provide: MAIL_DAILY_CAP,
      inject: [ENV],
      useFactory: (env: Env) => parseMailDailyCap(process.env, env.NODE_ENV),
    },
    {
      provide: DISK_PROBE,
      inject: [ENV],
      useFactory: (env: Env): DiskProbe =>
        // How full this machine happens to be is no business of the tests: they say.
        env.NODE_ENV === 'test'
          ? () => Promise.resolve({ used: 0, capacity: 1 })
          : diskProbe(parsePhotosConfig(process.env, env.NODE_ENV).directory),
    },
    {
      provide: SIGNUPS_PAUSE_AT,
      inject: [ENV],
      useFactory: (env: Env) => parseSignupsPauseAt(process.env, env.NODE_ENV),
    },
    SpendService,
    { provide: SPEND, useExisting: SpendService },
    SignupsService,
    SignupReopeningClock,
  ],
  exports: [SPEND],
})
export class SystemFlagsModule {}
