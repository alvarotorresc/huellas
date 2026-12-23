import type { Tx } from './tx.js';

export const MATCHING_PORT = Symbol('MatchingPort');

/** Scores the candidates and creates or updates the suggestions. */
export interface MatchingPort {
  onSighting(tx: Tx, sightingId: string): Promise<void>;
  onReport(tx: Tx, lostReportId: string): Promise<void>;
}
