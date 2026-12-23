import type { Tx } from './tx.js';

export const SHELTER_CUSTODY = Symbol('ShelterCustody');

export interface ShelterCustody {
  /**
   * The owner of `ownerAnimalId` has accepted a sighting that a shelter holds. If
   * the shelter had made a profile for it, that profile is closed as reclaimed and
   * the answer is `true`: the sighting is now of the owner's animal.
   */
  ownerAppeared(tx: Tx, sightingId: string, ownerAnimalId: string): Promise<boolean>;
}
