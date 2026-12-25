import { RecadoError } from 'recado-client';
import type { RecadoClient } from 'recado-client';
import { MailError } from '../mail/mailer.js';
import type { Email, Mailer } from '../mail/mailer.js';
import { askOnce } from './ask.js';

/** Email through the service, with a way of its own for what cannot wait for it. */
export class RecadoMailer implements Mailer {
  constructor(
    private readonly recado: RecadoClient,
    private readonly direct: Mailer,
    private readonly onBypass: (id: string) => void = () => {},
  ) {}

  async send(email: Email): Promise<void> {
    const { id, to, subject, text, html, replyTo, userRef, type = 'mail', priority } = email;
    try {
      for (const [index, address] of to.entries()) {
        await askOnce(() =>
          this.recado.notify({
            idempotencyKey: `mail:${id}:${index}`,
            type,
            priority,
            ...(userRef && { userRef }),
            email: { to: address, subject, text, html, ...(replyTo && { replyTo }) },
            ...(email.ttlSeconds && { ttlSeconds: email.ttlSeconds }),
          }),
        );
      }
    } catch (error) {
      if (!(error instanceof RecadoError)) throw error;
      // An animal was seen, or somebody is looking at the screen that asks for a code.
      // It may arrive twice, if the service had taken it and could not say so.
      if (error.retryable && priority === 'urgent') {
        this.onBypass(id);
        return this.direct.send(email);
      }
      throw new MailError(`The notification service answered ${error.code}`, error.retryable);
    }
  }
}
