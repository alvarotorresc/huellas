import { Global, Module } from '@nestjs/common';
import { EMAIL_CHANGE_NOTICE } from '../auth/index.js';
import { NOTIFICATION_PORT } from '../common/ports/notification.port.js';
import { ENV } from '../config/env.js';
import type { Env } from '../config/env.js';
import { MailModule } from '../mail/mail.module.js';
import { ContactLinks } from '../matches/contact-links.js';
import { API_URL, Composer, REPLY_TO, WEB_URL } from './composer.js';
import { NotificationDispatcher } from './dispatcher.js';
import { DestinationsController } from './destinations.controller.js';
import { Destinations } from './destinations.js';
import { EmailChangeMail } from './email-change-notice.js';
import { parseApiUrl, parseWebUrl, parseReplyTo } from './notifications.config.js';
import { NotificationsErasureStep } from './notifications.erasure.js';
import { NotificationOutbox } from './outbox.js';
import { Recipients } from './recipients.js';
import { NotificationTracking } from './tracking.js';

// Global: whoever needs NotificationPort injects the port without importing this module.
@Global()
@Module({
  imports: [MailModule],
  controllers: [DestinationsController],
  providers: [
    {
      provide: WEB_URL,
      inject: [ENV],
      useFactory: (env: Env) => parseWebUrl(process.env, env.NODE_ENV),
    },
    {
      provide: API_URL,
      inject: [ENV],
      useFactory: (env: Env) => parseApiUrl(process.env, env.NODE_ENV),
    },
    { provide: REPLY_TO, useFactory: () => parseReplyTo(process.env) },
    Recipients,
    Composer,
    NotificationOutbox,
    { provide: NOTIFICATION_PORT, useExisting: NotificationOutbox },
    NotificationDispatcher,
    NotificationTracking,
    Destinations,
    ContactLinks,
    NotificationsErasureStep,
    { provide: EMAIL_CHANGE_NOTICE, useClass: EmailChangeMail },
  ],
  exports: [NOTIFICATION_PORT, EMAIL_CHANGE_NOTICE, NotificationDispatcher],
})
export class NotificationsModule {}
