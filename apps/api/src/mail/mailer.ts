export const MAILER = Symbol('Mailer');

export interface Email {
  /** Stable for one message, so that a provider can drop a repeated attempt. */
  id: string;
  to: string[];
  subject: string;
  text: string;
  html: string;
  replyTo?: string;
}

export interface Mailer {
  send(email: Email): Promise<void>;
}

/**
 * A message that was not accepted. `retryable` is false when sending it again can
 * never work. The message never carries an address or any text of the email.
 */
export class MailError extends Error {
  override name = 'MailError';

  constructor(
    message: string,
    readonly retryable: boolean,
  ) {
    super(message);
  }
}
