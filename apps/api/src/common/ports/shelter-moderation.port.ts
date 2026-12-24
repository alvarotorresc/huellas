import type { Tx } from './tx.js';

export const SHELTER_MODERATION = Symbol('ShelterModeration');

export interface ShelterModeration {
  /**
   * Revokes the verification of a shelter in the caller's transaction, as the
   * administrator does when a report about it is right.
   */
  revokeShelter(tx: Tx, adminUserId: string, shelterId: string, reason: string): Promise<void>;
}
