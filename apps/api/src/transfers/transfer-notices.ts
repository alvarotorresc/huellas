// What whoever asked for a transfer of a sighting hears about how it ended.
import type { NotificationPort } from '../common/ports/notification.port.js';
import type { Tx } from '../common/ports/tx.js';
import type { Transfer } from '../generated/prisma/client.js';

export function tellHowItEnded(
  tx: Tx,
  notifications: NotificationPort,
  { id, fromUserId, sightingId }: Transfer,
  variant: 'accepted' | 'rejected' | 'expired' | 'returned',
): Promise<void> {
  return notifications.notify(tx, {
    key: 'TRANSFER_RESOLVED',
    recipient: fromUserId ? { userId: fromUserId } : { sightingId: sightingId! },
    entity: { type: 'TRANSFER', id },
    // Said long after the transfer was accepted, which was a message of its own.
    ...(variant === 'returned' && { occurrence: variant }),
    params: { variant },
  });
}

/**
 * A shelter that stops operating cannot answer: whoever was waiting for it is free
 * to take the animal elsewhere.
 */
export async function withdrawIncomingTransfers(
  tx: Tx,
  notifications: NotificationPort,
  shelterId: string,
): Promise<void> {
  const pending = await tx.transfer.findMany({
    where: { toShelterId: shelterId, kind: 'SIGHTING', status: 'REQUESTED' },
    orderBy: { id: 'asc' },
  });
  for (const transfer of pending) {
    await tx.transfer.update({
      where: { id: transfer.id },
      data: { status: 'EXPIRED', resolvedAt: new Date() },
    });
    // Worded as a refusal: nobody let seven days pass.
    await tellHowItEnded(tx, notifications, transfer, 'rejected');
  }
}
