import type { Tx } from './tx.js';

export const MATCH_PORT = Symbol('MatchPort');

export interface MatchPort {
  /** Closes every match of a report. */
  close(tx: Tx, lostReportId: string): Promise<void>;
  /** Blocks the matches of a sighting other than the accepted one. */
  block(tx: Tx, sightingId: string, winnerMatchId: string): Promise<void>;
  /** Records the reports the sighter recognised, proposing those not yet matched. */
  endorse(tx: Tx, sightingId: string, lostReportIds: string[]): Promise<void>;
  /**
   * Frees a sighting that a report had taken as its animal: it is active again, the
   * matches it blocked get their state back and it is scored for everybody. The match
   * that had accepted it must no longer be accepted.
   */
  release(tx: Tx, sightingId: string, reportAnimalId: string): Promise<void>;
}
