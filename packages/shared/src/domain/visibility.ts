import type { ReportStatus, ShelterStatus, SightingStatus, VerificationStatus } from './enums.js';

/** How long the page of a closed report keeps saying that it was closed. */
export const CLOSED_NOTICE_DAYS = 90;

/** How long an archived or closed sighting still opens from its address. */
export const SIGHTING_LINK_MONTHS = 12;

const DAY_MS = 24 * 60 * 60 * 1000;

export interface ReportVisibilityInput {
  status: ReportStatus;
  closedAt: Date | null;
  /** Set when the account or the animal profile behind the report was erased. */
  anonymizedAt: Date | null;
  /** Set when the administration took it down. */
  withdrawnAt?: Date | null;
}

/**
 * `FULL` shows the report, `CLOSED_NOTICE` only says that it was closed and
 * `false` answers as if it did not exist.
 */
export function isReportPublic(
  report: ReportVisibilityInput,
  now: Date,
): 'FULL' | 'CLOSED_NOTICE' | false {
  if (report.anonymizedAt || report.withdrawnAt) return false;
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

export interface SightingVisibilityInput {
  status: SightingStatus;
  archivedAt?: Date | null;
  closedAt?: Date | null;
  /** Set when the administration took it down, also after it had ended. */
  withdrawnAt?: Date | null;
}

/**
 * `LISTED` appears in lists and maps, `BY_LINK` only opens from its address, for
 * a year after it ended. Pass the shelter when the sighting belongs to one.
 */
export function isSightingPublic(
  sighting: SightingVisibilityInput,
  shelter?: ShelterVisibilityInput,
  now: Date = new Date(),
): 'LISTED' | 'BY_LINK' | false {
  const { status, withdrawnAt } = sighting;
  if (status === 'WITHDRAWN' || withdrawnAt || (shelter && !isShelterPublic(shelter))) {
    return false;
  }
  if (status === 'ACTIVE' || status === 'CONFIRMED') return 'LISTED';

  const ended = sighting.archivedAt ?? sighting.closedAt;
  if (!ended) return 'BY_LINK';
  const until = new Date(ended);
  until.setUTCMonth(until.getUTCMonth() + SIGHTING_LINK_MONTHS);
  return now <= until ? 'BY_LINK' : false;
}
