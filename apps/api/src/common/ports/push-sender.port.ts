// What a push channel has to offer the outbox. Nothing implements it yet, so every
// message that could go by push goes by email. Whoever does has to export it
// globally.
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
}

export interface PushSender {
  /** `false` when the person has no subscription that works any more. */
  send(userId: string, message: PushMessage): Promise<boolean>;
}
