// Closed sets of values. They mirror the database enums on purpose, so that the
// web application does not depend on the database client.

export const USER_STATUSES = ['ACTIVE', 'DELETED'] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

export const DEVICE_PLATFORMS = ['WEB', 'ANDROID'] as const;
export type DevicePlatform = (typeof DEVICE_PLATFORMS)[number];

export const DEVICE_STATUSES = ['ACTIVE', 'EXPIRED'] as const;
export type DeviceStatus = (typeof DEVICE_STATUSES)[number];

export const PUSH_CHANNELS = ['NONE', 'WEB_PUSH', 'FCM'] as const;
export type PushChannel = (typeof PUSH_CHANNELS)[number];

export const AUTH_CHALLENGE_KINDS = [
  'LOGIN_CODE',
  'LOGIN_LINK',
  'REAUTH_CODE',
  'EMAIL_CHANGE_CODE',
] as const;
export type AuthChallengeKind = (typeof AUTH_CHALLENGE_KINDS)[number];

export const SPECIES = ['DOG', 'CAT'] as const;
export type Species = (typeof SPECIES)[number];

export const SIZES = ['SMALL', 'MEDIUM', 'LARGE'] as const;
export type Size = (typeof SIZES)[number];

export const SEXES = ['MALE', 'FEMALE'] as const;
export type Sex = (typeof SEXES)[number];

export const COLORS = [
  'BLACK',
  'WHITE',
  'GREY',
  'BROWN',
  'TAN',
  'TABBY',
  'TRICOLOR',
  'MIXED',
] as const;
export type Color = (typeof COLORS)[number];

/** Apart from the colours of a coat: a collar is often red or blue, and never tabby. */
export const COLLAR_COLORS = [
  'RED',
  'BLUE',
  'GREEN',
  'YELLOW',
  'ORANGE',
  'PINK',
  'PURPLE',
  'BLACK',
  'WHITE',
  'GREY',
  'BROWN',
  'MULTICOLOR',
  'OTHER',
] as const;
export type CollarColor = (typeof COLLAR_COLORS)[number];

export const COAT_LENGTHS = ['SHORT', 'MEDIUM', 'LONG'] as const;
export type CoatLength = (typeof COAT_LENGTHS)[number];

export const COLLAR_STATUSES = ['YES', 'NO'] as const;
export type CollarStatus = (typeof COLLAR_STATUSES)[number];

export const MARKS = [
  'LIMPS',
  'MISSING_EYE',
  'MISSING_LEG',
  'FACE_PATCH',
  'TORN_EAR',
  'VISIBLE_SCAR',
  'VERY_THIN',
  'OTHER',
] as const;
export type Mark = (typeof MARKS)[number];

export const LOCATION_SOURCES = ['DEVICE', 'ADDRESS'] as const;
export type LocationSource = (typeof LOCATION_SOURCES)[number];

export const ANIMAL_STATUSES = [
  'AT_HOME',
  'LOST',
  'UNRESOLVED',
  'AT_SHELTER',
  'ADOPTION_AVAILABLE',
  'ADOPTION_RESERVED',
  'ADOPTED',
  'RECLAIMED',
] as const;
export type AnimalStatus = (typeof ANIMAL_STATUSES)[number];

export const REPORT_STATUSES = ['DRAFT', 'OPEN', 'CLOSED', 'ARCHIVED', 'WITHDRAWN'] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];

export const CLOSE_REASONS = ['FOUND', 'OTHER'] as const;
export type CloseReason = (typeof CLOSE_REASONS)[number];

export const SIGHTING_STATUSES = [
  'ACTIVE',
  'CONFIRMED',
  'CLOSED',
  'ARCHIVED',
  'WITHDRAWN',
] as const;
export type SightingStatus = (typeof SIGHTING_STATUSES)[number];

export const CURRENT_LOCATIONS = ['HOME', 'VET', 'SHELTER'] as const;
export type CurrentLocation = (typeof CURRENT_LOCATIONS)[number];

export const SIGHTING_CLOSE_CAUSES = ['AUTHOR', 'REPORT_CLOSED', 'ADOPTED', 'ADMIN'] as const;
export type SightingCloseCause = (typeof SIGHTING_CLOSE_CAUSES)[number];

export const MATCH_ORIGINS = [
  'SUGGESTED',
  'PROPOSED_BY_SIGHTER',
  'LINKED_FROM_PUBLIC_PAGE',
  'PROPOSED_BY_OWNER',
] as const;
export type MatchOrigin = (typeof MATCH_ORIGINS)[number];

export const MATCH_STATUSES = [
  'PENDING',
  'ACCEPTED',
  'REJECTED',
  'UNSURE',
  'BLOCKED',
  'CLOSED',
] as const;
export type MatchStatus = (typeof MATCH_STATUSES)[number];

export const ACTOR_KINDS = ['OWNER', 'SYSTEM'] as const;
export type ActorKind = (typeof ACTOR_KINDS)[number];

export const REVEAL_VIEWERS = ['OWNER', 'ADMIN'] as const;
export type RevealViewer = (typeof REVEAL_VIEWERS)[number];

export const SHELTER_KINDS = ['RESCUE', 'SANCTUARY', 'ASSOCIATION'] as const;
export type ShelterKind = (typeof SHELTER_KINDS)[number];

export const SHELTER_STATUSES = ['ACTIVE', 'FROZEN'] as const;
export type ShelterStatus = (typeof SHELTER_STATUSES)[number];

export const MEMBER_STATUSES = ['INVITED', 'ACTIVE', 'REMOVED'] as const;
export type MemberStatus = (typeof MEMBER_STATUSES)[number];

export const VERIFICATION_STATUSES = ['REQUESTED', 'APPROVED', 'REJECTED', 'REVOKED'] as const;
export type VerificationStatus = (typeof VERIFICATION_STATUSES)[number];

export const TRANSFER_KINDS = ['SIGHTING', 'ANIMAL'] as const;
export type TransferKind = (typeof TRANSFER_KINDS)[number];

export const TRANSFER_STATUSES = ['REQUESTED', 'ACCEPTED', 'REJECTED', 'EXPIRED'] as const;
export type TransferStatus = (typeof TRANSFER_STATUSES)[number];

/** Where "it is mine" stands about an animal that a shelter holds. */
export const SHELTER_CLAIM_STATES = ['REQUESTED', 'ACCEPTED', 'REJECTED'] as const;
export type ShelterClaimState = (typeof SHELTER_CLAIM_STATES)[number];

export const INTEREST_STATUSES = ['SENT'] as const;
export type InterestStatus = (typeof INTEREST_STATUSES)[number];

export const ALERT_ZONE_STATUSES = ['ACTIVE', 'MUTED'] as const;
export type AlertZoneStatus = (typeof ALERT_ZONE_STATUSES)[number];

export const NOTIFICATION_KEYS = [
  'LOGIN_CODE',
  'LOGIN_LINK',
  'ACCOUNT_DELETED_SUMMARY',
  'SIGHTING_LINKED',
  'STRONG_MATCH',
  'REPORT_REMINDER',
  'REPORT_ARCHIVED',
  'LINKED_SIGHTING_UPDATED',
  'SIGHTING_MAGIC_LINK',
  'SIGHTING_CONFIRMED',
  'SIGHTING_CONFIRMATION_REVERTED',
  'REPORT_CLOSED_THANKS',
  'CUSTODY_CHECK',
  'TRANSFER_RESOLVED',
  'ANIMAL_NOW_AT_SHELTER',
  'ZONE_NEW_REPORT',
  'ZONE_NEW_SIGHTING',
  'ZONE_QUIET_DIGEST',
  'SHELTER_MEMBER_INVITE',
  'TRANSFER_REQUESTED',
  'SHELTER_CLAIM_REQUESTED',
  'SHELTER_REPORT_MATCH',
  'SHELTER_ANIMAL_RECLAIMED',
  'SHELTER_ADOPTION_INTEREST',
  'SHELTER_FROZEN',
  'VERIFICATION_RESOLVED',
  'ADOPTION_TRANSFER_CODE',
  'ADMIN_ACCOUNT_FLAGGED',
  'CONTENT_REMOVED',
  'CONTACT_PERMISSION_REQUESTED',
  'CONTACT_PERMISSION_GRANTED',
  'SHELTER_CLAIM_ANSWERED',
] as const;
export type NotificationKey = (typeof NOTIFICATION_KEYS)[number];

export const NOTIFICATION_CHANNELS = ['PUSH', 'EMAIL'] as const;
export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number];

export const NOTIFICATION_STATUSES = [
  'PENDING',
  'SENT',
  'DELIVERED',
  'OPENED',
  'FAILED',
  'CANCELLED',
] as const;
export type NotificationStatus = (typeof NOTIFICATION_STATUSES)[number];

export const ENTITY_TYPES = [
  'LOST_REPORT',
  'SIGHTING',
  'ANIMAL',
  'SHELTER',
  'VERIFICATION',
  'TRANSFER',
  'INTEREST',
  'COMPLAINT',
  'MEMBERSHIP',
  'AUTH_CHALLENGE',
  'ZONE_DIGEST',
] as const;
export type EntityType = (typeof ENTITY_TYPES)[number];

export const COMPLAINT_ORIGINS = ['PERSON', 'SYSTEM'] as const;
export type ComplaintOrigin = (typeof COMPLAINT_ORIGINS)[number];

export const COMPLAINT_REASONS = [
  'SPAM',
  'SCAM',
  'INAPPROPRIATE',
  'ANIMAL_FOR_SALE',
  'OTHER',
  'DAILY_LIMIT_EXCEEDED',
  'CONTACT_LIMIT_EXCEEDED',
] as const;
export type ComplaintReason = (typeof COMPLAINT_REASONS)[number];

/** The reasons a person can give; the others are raised by the application. */
export const FINDER_COMPLAINT_REASONS = [
  'SPAM',
  'SCAM',
  'INAPPROPRIATE',
  'ANIMAL_FOR_SALE',
  'OTHER',
] as const satisfies ComplaintReason[];

/** A question about a contact, as it is stored. */
export const CONTACT_REQUEST_STATUSES = ['PENDING', 'GRANTED', 'DECLINED', 'REVIEW'] as const;
export type ContactRequestStatus = (typeof CONTACT_REQUEST_STATUSES)[number];

/** The same, as the owner of the report reads it: an unanswered one runs out. */
export const CONTACT_REQUEST_STATES = ['WAITING', 'DECLINED', 'NO_ANSWER', 'UNDER_REVIEW'] as const;
export type ContactRequestState = (typeof CONTACT_REQUEST_STATES)[number];

export const COMPLAINT_STATUSES = [
  'PENDING',
  'IN_REVIEW',
  'RESOLVED_REMOVED',
  'RESOLVED_DISMISSED',
] as const;
export type ComplaintStatus = (typeof COMPLAINT_STATUSES)[number];

export const SUSPENSION_SCOPES = ['GLOBAL', 'AREA'] as const;
export type SuspensionScope = (typeof SUSPENSION_SCOPES)[number];

export const SUSPENSION_STATUSES = ['ACTIVE', 'LIFTED'] as const;
export type SuspensionStatus = (typeof SUSPENSION_STATUSES)[number];
