// The messages the owner of a report gets about one of its matches. Both critical
// notifications share a key per owner, report and sighting, so however often a
// pair is announced, only one of them ever goes out.
import { criticalDedupeKey } from '@huellas/shared';
import type { ScoreResult } from '@huellas/shared';
import type { NotificationPort } from '../common/ports/notification.port.js';
import type { Tx } from '../common/ports/tx.js';
import type { Match, NotificationKey } from '../generated/prisma/client.js';

/** What a match keeps of its score, next to the number itself. */
export type StoredExplanation = ScoreResult['explanation'] & { chip: ScoreResult['chip'] };

export function storedScore({ score, pointsInPlay, chip, explanation }: ScoreResult): {
  score: number | null;
  pointsInPlay: number;
  explanation: StoredExplanation;
} {
  return { score, pointsInPlay, explanation: { ...explanation, chip } };
}

export function explanationOf(match: Pick<Match, 'explanation'>): StoredExplanation | null {
  return match.explanation as unknown as StoredExplanation | null;
}

export interface Pair {
  ownerUserId: string;
  lostReportId: string;
  sightingId: string;
}

export function alertOwner(
  tx: Tx,
  notifications: NotificationPort,
  key: Extract<NotificationKey, 'STRONG_MATCH' | 'SIGHTING_LINKED'>,
  { ownerUserId, lostReportId, sightingId }: Pair,
): Promise<void> {
  return notifications.notify(tx, {
    key,
    recipient: { userId: ownerUserId },
    entity: { type: 'SIGHTING', id: sightingId },
    params: { lostReportId },
  });
}

/** Drops the message about a pair that is still waiting to be sent. */
export function silenceAlert(
  tx: Tx,
  notifications: NotificationPort,
  { ownerUserId, lostReportId, sightingId }: Pair,
): Promise<void> {
  return notifications.cancel(tx, criticalDedupeKey(ownerUserId, lostReportId, sightingId));
}
