import type { Tx } from './tx.js';

export const SHORT_CODE_PORT = Symbol('ShortCodePort');

export interface ShortCodePort {
  /** Returns the code without the display prefix. */
  assign(tx: Tx, target: { animalId: string } | { lostReportId: string }): Promise<string>;
}
