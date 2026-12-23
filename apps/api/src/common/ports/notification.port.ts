import type { EntityType, NotificationKey } from '../../generated/prisma/client.js';
import type { Tx } from './tx.js';

export const NOTIFICATION_PORT = Symbol('NotificationPort');

export type NotificationRecipient =
  { userId: string } | { shelterId: string } | { sightingId: string };

export interface NotificationRequest {
  key: NotificationKey;
  /** `null` when the address is found through the entity, such as a sign-in code. */
  recipient: NotificationRecipient | null;
  entity: { type: EntityType; id: string };
  /** Tells apart two messages of the same key about the same entity. */
  occurrence?: string;
  /** Identifiers and enum values only. Never text, never personal data. */
  params?: Record<string, string>;
  notBefore?: Date;
}

/** Writes to the outbox, so a message exists only if the change that caused it does. */
export interface NotificationPort {
  notify(tx: Tx, request: NotificationRequest): Promise<void>;
  cancel(tx: Tx, dedupeKey: string): Promise<void>;
}
