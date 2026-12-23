// The zone published instead of an exact point. Whoever writes a point of a report
// or of a sighting stores what this answers next to it.
import { createHmac, randomBytes } from 'node:crypto';
import { fuzzPoint } from '@huellas/shared';
import type { LatLng } from '@huellas/shared';

export const FUZZ_SECRET_MIN_LENGTH = 32;
let generated: Buffer | undefined;

/**
 * `FUZZ_SECRET` must never change: every published zone would move, and two zones
 * of the same place narrow it down. Outside production a missing one is replaced by
 * a secret of this process.
 */
function secret(): Buffer | string {
  return process.env.FUZZ_SECRET || (generated ??= randomBytes(FUZZ_SECRET_MIN_LENGTH));
}

export function publicPoint(exact: LatLng): LatLng {
  return fuzzPoint(exact, (message) => createHmac('sha256', secret()).update(message).digest());
}
