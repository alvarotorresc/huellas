// Puts an account in front of the administrator, once a day however often it asks.
import type { NotificationPort } from '../common/ports/notification.port.js';
import type { Tx } from '../common/ports/tx.js';
import type { ComplaintReason } from '../generated/prisma/client.js';
import { madridDay } from '../common/days.js';

export async function flagAccount(
  tx: Tx,
  notifications: NotificationPort,
  userId: string,
  reason: Extract<ComplaintReason, 'DAILY_LIMIT_EXCEEDED' | 'CONTACT_LIMIT_EXCEEDED'>,
): Promise<void> {
  const [complaint] = await tx.complaint.createManyAndReturn({
    data: [
      {
        accountUserId: userId,
        origin: 'SYSTEM',
        reason,
        systemDay: new Date(`${madridDay(new Date())}T00:00:00Z`),
      },
    ],
    skipDuplicates: true,
  });
  if (!complaint) return;

  const admin = await tx.user.findFirst({
    where: { isAdmin: true, status: 'ACTIVE' },
    select: { id: true },
  });
  if (!admin) return;
  await notifications.notify(tx, {
    key: 'ADMIN_ACCOUNT_FLAGGED',
    recipient: { userId: admin.id },
    entity: { type: 'COMPLAINT', id: complaint.id },
  });
}
