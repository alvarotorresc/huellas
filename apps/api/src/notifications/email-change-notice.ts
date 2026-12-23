import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { appConfig } from '@huellas/shared';
import { PinoLogger } from 'nestjs-pino';
import type { EmailChangeNotice } from '../auth/index.js';
import type { Tx } from '../common/ports/tx.js';
import { MAILER } from '../mail/mailer.js';
import type { Mailer } from '../mail/mailer.js';
import { renderEmail } from '../mail/template.js';
import { EMAIL_CHANGED_TEXTS, EMAIL_TEXTS } from './texts.es.js';

/**
 * Has no key of its own and leaves no row, so it is sent at once. The change does
 * not wait for the mail provider, nor fail with it.
 */
@Injectable()
export class EmailChangeMail implements EmailChangeNotice {
  constructor(
    @Inject(MAILER) private readonly mailer: Mailer,
    private readonly logger: PinoLogger,
  ) {}

  notifyPrevious(_tx: Tx, previousEmail: string): Promise<void> {
    const content = renderEmail({
      ...EMAIL_CHANGED_TEXTS,
      values: { brand: appConfig.displayName },
      footer: EMAIL_TEXTS.footer,
    });
    void this.mailer
      .send({ id: randomUUID(), to: [previousEmail], ...content })
      .catch((error: unknown) => {
        this.logger.error({ err: error }, 'The previous address was not told of the change');
      });
    return Promise.resolve();
  }
}
