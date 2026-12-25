// What a push channel has to offer the outbox. Without one, every message that could
// go by push goes by email. Whoever implements it has to export it globally.
export const PUSH_SENDER = Symbol('PushSender');

/** A button of a push, which only opens a screen. */
export interface PushAction {
  title: string;
  url: string;
}

export interface PushMessage {
  notificationId: string;
  title: string;
  body: string;
  url?: string;
  actions?: PushAction[];
  /** What to send if the push does not make it. Only for a sender that `backsUp`. */
  email?: PushBackup;
}

export interface PushBackup {
  to: string;
  subject: string;
  text: string;
  html: string;
  replyTo?: string;
}

export interface PushSender {
  /** It takes the email behind a push that is not urgent, and sends it when it has to. */
  readonly backsUp: boolean;
  /** `false` when the person has no subscription that works any more. */
  send(userId: string, message: PushMessage): Promise<boolean>;
}
