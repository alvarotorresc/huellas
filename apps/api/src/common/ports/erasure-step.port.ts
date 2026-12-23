import { DiscoveryService } from '@nestjs/core';
import type { Tx } from './tx.js';

/** One module's share of deleting an account, inside a single transaction. */
export interface ErasureStep {
  /** Steps run from the lowest number to the highest. */
  readonly order: number;
  erase(tx: Tx, userId: string): Promise<void>;
}

/** Marks a provider as a step, so that nobody keeps a central list of them. */
export const ErasureStepProvider = DiscoveryService.createDecorator();
