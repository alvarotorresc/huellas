import type { Tx } from './tx.js';

export const SHELTER_CUSTODY = Symbol('ShelterCustody');

export interface ShelterCustody {
  /**
   * A shelter said the animal it holds is the one of a claim: the profile it had
   * made for it closes, and how everything was is written down on the claim.
   */
  ownerConfirmed(tx: Tx, matchId: string, ownerAnimalId: string): Promise<void>;

  /**
   * The same confirmation is undone: the profile is as it was, and the claim that
   * recorded it is gone. The shelter is told unless it is the one undoing it.
   * Answers the animal the sighting was linked to, or `undefined` when no shelter
   * had confirmed anything.
   */
  confirmationUndone(
    tx: Tx,
    sightingId: string,
    ownerAnimalId: string,
    options?: { byShelter?: boolean },
  ): Promise<string | null | undefined>;
}
