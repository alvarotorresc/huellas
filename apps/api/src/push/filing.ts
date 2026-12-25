// How a message is filed on the device, and for how long it is worth showing.
import { createHash } from 'node:crypto';
import { NOTIFICATION_TIMING } from '@levy/shared';
import type { Notification, NotificationKey } from '../generated/prisma/client.js';
import { isSightingState } from '../notifications/current-state.js';

const HOUR = 3600;

/** What an app files a message under, each with its own settings on the phone. */
export type Kind = 'urgent' | 'nearby' | 'updates';

function kindOf(key: NotificationKey, critical: boolean): Kind {
  if (critical) return 'urgent';
  return key.startsWith('ZONE_') ? 'nearby' : 'updates';
}

/** How long a message is still worth showing to a device that was off. */
function ttlOf(key: NotificationKey, critical: boolean): number {
  // By then the email has taken over.
  if (critical) return NOTIFICATION_TIMING.criticalEmailAfterMinutes * 60;
  if (key === 'ZONE_NEW_REPORT' || key === 'ZONE_NEW_SIGHTING') return 4 * HOUR;
  return 24 * HOUR;
}

export interface Filing {
  tag: string;
  kind: Kind;
  ttlSeconds: number;
  collapseKey?: string;
}

export function filing(
  { key, critical, entityId }: Pick<Notification, 'key' | 'critical' | 'entityId'>,
  notificationId: string,
): Filing {
  // Critical messages are never folded into one another.
  const tag = critical ? notificationId : `${key}:${entityId}`;
  // A device that was off gets only the newest word on how a sighting stands:
  // two that replace each other may not arrive in order.
  const replaces = isSightingState(key) ? `sighting:${entityId}` : tag;
  return {
    tag,
    kind: kindOf(key, critical),
    ttlSeconds: ttlOf(key, critical),
    // Firebase keeps only four keys for a device that is off, and every critical
    // message has a tag of its own: with a key, a fifth one could be lost.
    ...(!critical && {
      collapseKey: createHash('sha256').update(replaces).digest('base64url').slice(0, 32),
    }),
  };
}
