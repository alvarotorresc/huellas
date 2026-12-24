// What can be reported or looked at, and the column of a complaint that names it.
import { versionOf } from '../common/version-of.js';

export const COMPLAINT_TARGETS = ['REPORT', 'SIGHTING', 'SHELTER', 'LISTING', 'ACCOUNT'] as const;
export type ComplaintTarget = (typeof COMPLAINT_TARGETS)[number];

/** What has something published that can be taken down. */
export type ContentKind = Exclude<ComplaintTarget, 'ACCOUNT'>;

export const TARGET_COLUMN = {
  REPORT: 'lostReportId',
  SIGHTING: 'sightingId',
  SHELTER: 'shelterId',
  LISTING: 'animalId',
  ACCOUNT: 'accountUserId',
} as const satisfies Record<ComplaintTarget, string>;

export const targetOf = (kind: ComplaintTarget, id: string) => ({ [TARGET_COLUMN[kind]]: id });

export const isComplaintTarget = (kind: string): kind is ComplaintTarget =>
  (COMPLAINT_TARGETS as readonly string[]).includes(kind);

/** Statuses of a complaint that still waits for the administrator. */
export const WAITING = ['PENDING', 'IN_REVIEW'] as const;

/** Names the reports waiting, so that none is turned down without having been read. */
export const versionOfWaiting = (complaints: { id: string }[]) =>
  versionOf(complaints.map(({ id }) => id).sort());
