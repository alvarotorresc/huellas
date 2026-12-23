import type { NotificationKey } from '../domain/enums.js';
import { NOTIFICATIONS } from './notifications.js';

/**
 * Identifies one message, so that it is never sent twice. `occurrence` tells
 * apart the times the same thing happens again about the same entity.
 */
export function dedupeKey(
  key: NotificationKey,
  { recipient, entity, occurrence }: { recipient: string; entity: string; occurrence?: string },
): string {
  if (NOTIFICATIONS[key].critical) {
    throw new Error(`${key} is identified by its pair: use criticalDedupeKey`);
  }
  return [key, recipient, entity, occurrence].filter((part) => part !== undefined).join(':');
}

/**
 * Shared by both critical notifications, so that an owner hears about a pair of
 * report and sighting only once, whichever of the two comes first.
 */
export function criticalDedupeKey(recipient: string, reportId: string, sightingId: string): string {
  return ['CRITICAL', recipient, reportId, sightingId].join(':');
}
