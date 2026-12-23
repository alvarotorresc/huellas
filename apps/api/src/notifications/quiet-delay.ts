// What is not critical waits for the quiet hours of the person to end. The emails
// that a shelter or somebody without an account get have none to wait for.
import { NOTIFICATIONS } from '@huellas/shared';
import type { Tx } from '../common/ports/tx.js';
import type { Notification } from '../generated/prisma/client.js';
import { quietUntil, quietWindowOf, timeZoneOf } from './quiet-hours.js';

/** Until when a message has to wait, or `null` if it can leave now. */
export async function quietDelay(tx: Tx, row: Notification, now: Date): Promise<Date | null> {
  if (NOTIFICATIONS[row.key].quietHours === 'IGNORES') return null;
  let userId = row.recipientUserId;
  if (row.recipientSightingId) {
    const sighting = await tx.sighting.findUnique({
      where: { id: row.recipientSightingId },
      select: { authorUserId: true },
    });
    userId = sighting?.authorUserId ?? null;
  }
  if (!userId) return null;
  const user = await tx.user.findUnique({ where: { id: userId } });
  const window = user && quietWindowOf(user);
  return window ? quietUntil(window, await timeZoneOf(tx, userId), now) : null;
}
