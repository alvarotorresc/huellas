import { Logger, Module } from '@nestjs/common';
import { ENV } from '../config/env.js';
import type { Env } from '../config/env.js';
import { BrevoMailer } from './brevo.mailer.js';
import { parseMailConfig } from './mail.config.js';
import { MAILER } from './mailer.js';
import type { Mailer } from './mailer.js';
import { SinkMailer } from './sink.mailer.js';

@Module({
  providers: [
    {
      provide: MAILER,
      inject: [ENV],
      useFactory: (env: Env): Mailer => {
        const config = parseMailConfig(process.env, env.NODE_ENV);
        if (config.transport === 'brevo') return new BrevoMailer(config);
        const logger = new Logger('MailModule');
        return new SinkMailer({
          ...config,
          onWrite: (path) => logger.log(`Email written to ${path}`),
        });
      },
    },
  ],
  exports: [MAILER],
})
export class MailModule {}
