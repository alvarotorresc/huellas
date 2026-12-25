import { Logger, Module } from '@nestjs/common';
import type { RecadoClient } from 'recado-client';
import { ENV } from '../config/env.js';
import type { Env } from '../config/env.js';
import { RECADO } from '../recado/recado.config.js';
import { RecadoMailer } from '../recado/recado.mailer.js';
import { BrevoMailer } from './brevo.mailer.js';
import { parseMailConfig } from './mail.config.js';
import { MAILER } from './mailer.js';
import type { Mailer } from './mailer.js';
import { SinkMailer } from './sink.mailer.js';

function ownMailer(env: Env, logger: Logger): Mailer {
  const config = parseMailConfig(process.env, env.NODE_ENV);
  if (config.transport === 'brevo') return new BrevoMailer(config);
  return new SinkMailer({
    ...config,
    onWrite: (path) => logger.log(`Email written to ${path}`),
  });
}

@Module({
  providers: [
    {
      provide: MAILER,
      inject: [ENV, { token: RECADO, optional: true }],
      useFactory: (env: Env, recado?: RecadoClient): Mailer => {
        const logger = new Logger('MailModule');
        const direct = ownMailer(env, logger);
        if (!recado) return direct;
        return new RecadoMailer(recado, direct, (id) =>
          logger.warn(`Email ${id} sent without the notification service, which is down`),
        );
      },
    },
  ],
  exports: [MAILER],
})
export class MailModule {}
