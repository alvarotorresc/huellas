import { DiscoveryService } from '@nestjs/core';

/** A scheduled rule. Running it twice changes nothing more: the stored state decides. */
export interface Clock {
  run(now: Date): Promise<void>;
}

/** Marks a provider as a clock, so that nobody keeps a central list of them. */
export const ClockProvider = DiscoveryService.createDecorator();
