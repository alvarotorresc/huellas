// How the report or the sighting a notification is about stands now.
import { isSightingPublic } from '@huellas/shared';
import type { NotificationState } from '@huellas/shared';
import { shelterInput } from '../common/views/public-sighting.js';
import type { SightingRow } from '../common/views/public-sighting.js';
import type { LostReport } from '../generated/prisma/client.js';

export function reportState(
  report: Pick<LostReport, 'status' | 'closeReason' | 'anonymizedAt'>,
): NotificationState {
  if (report.anonymizedAt) return 'UNAVAILABLE';
  switch (report.status) {
    case 'OPEN':
      return 'CURRENT';
    case 'CLOSED':
      return report.closeReason === 'FOUND' ? 'FOUND' : 'CLOSED';
    case 'ARCHIVED':
      return 'ARCHIVED';
    default:
      return 'UNAVAILABLE';
  }
}

export function sightingState(
  sighting: Pick<SightingRow, 'status' | 'shelter'>,
): NotificationState {
  const { status, shelter } = sighting;
  if (!isSightingPublic({ status }, shelter ? shelterInput(shelter) : undefined)) {
    return 'UNAVAILABLE';
  }
  if (status === 'ACTIVE') return 'CURRENT';
  return status === 'CONFIRMED' ? 'CONFIRMED' : status === 'ARCHIVED' ? 'ARCHIVED' : 'CLOSED';
}
