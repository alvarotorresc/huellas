export const MAILER = Symbol('Mailer');

export interface Email {
  /** Stable for one message, so that a provider can drop a repeated attempt. */
  id: string;
  to: string[];
  subject: string;
  text: string;
  html: string;
  replyTo?: string;
  /** What kind of message it is, for the history of whoever delivers it. */
  type?: string;
  /** The account it is for, so that what was sent goes when the account does. */
  userRef?: string;
  /** `urgent` cannot wait, not even for a service that is down. */
  priority?: 'urgent' | 'transactional' | 'normal';
  /** After this it is worth nothing. */
  ttlSeconds?: number;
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
