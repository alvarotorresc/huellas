// A shelter that nobody runs any more: out of public until the administration
// brings it back. Its animals stay its own.
import { canTransition, machines } from '@huellas/shared';
import type { NotificationPort } from '../common/ports/notification.port.js';
import type { Tx } from '../common/ports/tx.js';
import { withdrawIncomingTransfers } from '../transfers/transfer-notices.js';

/** The caller holds the shelter for update. */
export async function freezeShelter(
  tx: Tx,
  notifications: NotificationPort,
  shelterId: string,
): Promise<void> {
  const shelter = await tx.shelter.findUniqueOrThrow({
    where: { id: shelterId },
    select: { status: true },
  });
  if (!canTransition(machines.shelter, shelter.status, 'FROZEN', 'SYSTEM')) return;

  await tx.shelter.update({ where: { id: shelterId }, data: { status: 'FROZEN' } });
  // An old invitation must not let somebody in once the shelter is brought back.
  await tx.shelterMember.deleteMany({ where: { shelterId, status: 'INVITED' } });
  await withdrawIncomingTransfers(tx, notifications, shelterId);

  // It can happen again after a reactivation, and has to be said again.
  const occurrence = String(Date.now());
  const entity = { type: 'SHELTER' as const, id: shelterId };
  const admin = await tx.user.findFirst({
    where: { isAdmin: true, status: 'ACTIVE' },
    select: { id: true },
  });
  if (admin) {
    await notifications.notify(tx, {
      key: 'SHELTER_FROZEN',
      recipient: { userId: admin.id },
      entity,
      occurrence,
      params: { variant: 'admin' },
    });
  }
  await notifications.notify(tx, {
    key: 'SHELTER_FROZEN',
    recipient: { shelterId },
    entity,
    occurrence,
    params: { variant: 'shelter' },
  });
}
