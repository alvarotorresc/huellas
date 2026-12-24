// How the report or the sighting a notification is about stands now.
import type { Tx } from '../common/ports/tx.js';
import { isSightingPublic } from '@huellas/shared';
import type { NotificationState } from '@huellas/shared';
import { shelterInput } from '../common/views/public-sighting.js';
import type { SightingRow } from '../common/views/public-sighting.js';
import type { LostReport, Notification } from '../generated/prisma/client.js';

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

/**
 * Whether what a message was going to ask or announce stopped being so while it
 * waited, for quiet hours or for the daily ration of email. Nobody is asked
 * whether they are still looking after they have said it, or found their animal.
 */
export async function isOutdated(tx: Tx, row: Notification): Promise<boolean> {
  const { key, entityId, createdAt } = row;
  if (key === 'REPORT_REMINDER' || key === 'REPORT_ARCHIVED') {
    const report = await tx.lostReport.findUnique({ where: { id: entityId! } });
    if (!report || report.withdrawnAt) return true;
    if (report.renewedAt && report.renewedAt > createdAt) return true;
    return key === 'REPORT_REMINDER' && report.status !== 'OPEN';
  }
  if (key === 'SHELTER_CLAIM_REQUESTED') return claimTakenBack(tx, row);
  if (key !== 'CUSTODY_CHECK') return false;
  const sighting = await tx.sighting.findUnique({ where: { id: entityId! } });
  return (
    sighting?.status !== 'ACTIVE' ||
    sighting.shelterId !== null ||
    sighting.expiryAnchorAt > createdAt
  );
}

/** A claim somebody no longer makes, or already answered, asks the shelter nothing. */
async function claimTakenBack(tx: Tx, { entityId, params }: Notification): Promise<boolean> {
  const { lostReportId, variant } = params as { lostReportId: string; variant: string };
  if (variant === 'withdrawn') return false;
  const waiting = await tx.shelterClaim.count({
    where: {
      status: 'REQUESTED',
      match: { sightingId: entityId!, lostReportId, status: 'ACCEPTED' },
    },
  });
  return waiting === 0;
}
