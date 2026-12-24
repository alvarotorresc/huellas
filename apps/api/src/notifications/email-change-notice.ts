import { randomUUID } from 'node:crypto';
import { Inject, Injectable, Optional } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import type { EmailChangeNotice } from '../auth/index.js';
import type { Tx } from '../common/ports/tx.js';
import { MAILER } from '../mail/mailer.js';
import type { Mailer } from '../mail/mailer.js';
import { renderEmail } from '../mail/template.js';
import { REPLY_TO, WEB_URL } from './composer.js';
import { EMAIL_CHANGED_TEXTS } from './texts.es.js';

/**
 * Has no key of its own and leaves no row, so it is sent at once. The change does
 * not wait for the mail provider, nor fail with it.
 */
@Injectable()
export class EmailChangeMail implements EmailChangeNotice {
  constructor(
    @Inject(MAILER) private readonly mailer: Mailer,
    private readonly logger: PinoLogger,
    @Inject(WEB_URL) private readonly webUrl: string,
    @Optional() @Inject(REPLY_TO) private readonly replyTo?: string,
  ) {}

  notifyPrevious(_tx: Tx, previousEmail: string): Promise<void> {
    const { answered, paragraphs, preview, ...text } = EMAIL_CHANGED_TEXTS;
    const content = renderEmail(
      {
        ...text,
        preview: this.replyTo ? answered.preview : preview,
        paragraphs: this.replyTo ? [...paragraphs, answered.paragraph] : paragraphs,
      },
      this.webUrl,
    );
    void this.mailer
      .send({ id: randomUUID(), to: [previousEmail], replyTo: this.replyTo, ...content })
      .catch((error: unknown) => {
        this.logger.error({ err: error }, 'The previous address was not told of the change');
      });
    return Promise.resolve();
  }
}
