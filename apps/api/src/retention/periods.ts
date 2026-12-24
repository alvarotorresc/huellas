// How long everything is kept. The figures are provisional until the legal review,
// and changing one here is all it takes. README.md says what each one deletes.
export const RETENTION = {
  /** Days a contact outlives the sighting it was left with. */
  contactDays: 30,
  /** Months an archived report can still be reopened, holding its contacts. */
  reopeningMonths: 12,
  /** Months after archiving when the photos go. */
  photoMonths: 12,
  /** The same once the disk of the photos is past its second step. */
  photoMonthsWhenFull: 6,
  /** Months kept of what protects people from abuse. */
  withdrawnMonths: 24,
  complaintMonths: 24,
  suspensionMonths: 24,
  adminLogMonths: 24,
  /** Addresses and devices counted by the rate limits. */
  rateLimitDays: 30,
  /** Days until a sent message only keeps what the figures need. */
  notificationDays: 90,
  /** Days a sent email keeps which address it went to, as a keyed hash. */
  mailRationDays: 2,
  /** Days the record of what somebody heard through a zone is kept. */
  zoneAlertDays: 90,
  interestMonths: 12,
  rejectedVerificationMonths: 12,
} as const;
