import { Global, Module } from '@nestjs/common';
import type { RecadoClient } from 'recado-client';
import { PinoLogger } from 'nestjs-pino';
import { PUSH_SENDER } from '../common/ports/push-sender.port.js';
import { PrismaService } from '../database/prisma.service.js';
import { NotificationTracking } from '../notifications/tracking.js';
import { PeopleSync } from '../recado/people-sync.js';
import { RECADO } from '../recado/recado.config.js';
import { RecadoPushSender } from '../recado/recado.push-sender.js';
import { Acknowledgements } from './acknowledgements.service.js';
import { PushController } from './push.controller.js';
import { DevicePushSender } from './push-sender.js';
import { parsePushConfig, PUSH_CONFIG } from './push.config.js';
import type { PushConfig } from './push.config.js';
import { SubscriptionsService } from './subscriptions.service.js';

// Global: the outbox injects the sender without importing this module.
@Global()
@Module({
  controllers: [PushController],
  providers: [
    { provide: PUSH_CONFIG, useFactory: () => parsePushConfig(process.env) },
    {
      provide: PUSH_SENDER,
      inject: [
        PUSH_CONFIG,
        PrismaService,
        PinoLogger,
        PeopleSync,
        { token: RECADO, optional: true },
      ],
      // Without any key there is no sender, and the outbox goes by email.
      useFactory: (
        config: PushConfig,
        prisma: PrismaService,
        logger: PinoLogger,
        people: PeopleSync,
        recado?: RecadoClient,
      ) => {
        if (recado) return new RecadoPushSender(prisma, recado, people);
        return config.webPush || config.fcm
          ? new DevicePushSender(prisma, logger, config)
          : undefined;
      },
    },
    SubscriptionsService,
    NotificationTracking,
    Acknowledgements,
  ],
  exports: [PUSH_SENDER],
})
export class PushModule {}
