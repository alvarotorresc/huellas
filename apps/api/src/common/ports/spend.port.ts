import type { NotificationKey } from '../../generated/prisma/client.js';

export const SPEND = Symbol('Spend');

/** How full something that costs money is, and the step that puts it in. */
export interface Gauge {
  used: number;
  capacity: number;
  percent: number;
  /** 0 below the first step, then 1, 2 and 3. */
  level: number;
}

/**
 * The service gives things up in steps as the daily email or the disk of the
 * photos fill. What an owner depends on is never among them.
 */
export interface Spend {
  gauges(now: Date): Promise<{ mail: Gauge; disk: Gauge }>;
  /** Step of the disk alone, which is what photos answer to. */
  diskLevel(): Promise<number>;
  /** Whether the disk is so full that new accounts stop. */
  stopsSignups(): Promise<boolean>;
  /** When an email that can wait should be tried again, or `null` to send it now. */
  holdMail(key: NotificationKey, now: Date): Promise<Date | null>;
}
