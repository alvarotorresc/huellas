import type { ReportStatus, ShelterStatus, SightingStatus, VerificationStatus } from './enums.js';

/** How long the page of a closed report keeps saying that it was closed. */
export const CLOSED_NOTICE_DAYS = 90;

const DAY_MS = 24 * 60 * 60 * 1000;

export interface ReportVisibilityInput {
  status: ReportStatus;
  closedAt: Date | null;
  /** Set when the account or the animal profile behind the report was erased. */
  anonymizedAt: Date | null;
}

/**
 * `FULL` shows the report, `CLOSED_NOTICE` only says that it was closed and
 * `false` answers as if it did not exist.
 */
export function isReportPublic(
  report: ReportVisibilityInput,
  now: Date,
): 'FULL' | 'CLOSED_NOTICE' | false {
  if (report.anonymizedAt) return false;
  if (report.status === 'OPEN') return 'FULL';
  if (report.status !== 'CLOSED' || !report.closedAt) return false;

  const elapsed = now.getTime() - report.closedAt.getTime();
  return elapsed <= CLOSED_NOTICE_DAYS * DAY_MS ? 'CLOSED_NOTICE' : false;
}

export interface ShelterVisibilityInput {
  status: ShelterStatus;
  verification: VerificationStatus | null;
}

export function isShelterPublic(shelter: ShelterVisibilityInput): boolean {
  return shelter.status === 'ACTIVE' && shelter.verification === 'APPROVED';
}

/**
 * `LISTED` appears in lists and maps, `BY_LINK` only opens from its address.
 * Pass the shelter when the sighting belongs to one.
 */
export function isSightingPublic(
  sighting: { status: SightingStatus },
  shelter?: ShelterVisibilityInput,
): 'LISTED' | 'BY_LINK' | false {
  if (sighting.status === 'WITHDRAWN' || (shelter && !isShelterPublic(shelter))) return false;
  return sighting.status === 'ACTIVE' || sighting.status === 'CONFIRMED' ? 'LISTED' : 'BY_LINK';
}
