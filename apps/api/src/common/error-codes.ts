import type { ErrorCode } from '@huellas/shared';

/**
 * Every code a response can carry. The generic ones come from the shared package;
 * the rest are those of each resource, listed here so that the modules can be
 * written in parallel. The client chooses the text people read by code.
 */
export type ApiErrorCode =
  | ErrorCode
  // Any route.
  | 'CAPTCHA_REQUIRED'
  | 'CAPTCHA_INVALID'
  | 'IDEMPOTENCY_KEY_REQUIRED'
  | 'IDEMPOTENCY_KEY_REUSED'
  | 'REQUEST_IN_PROGRESS'
  | 'REAUTH_REQUIRED'
  | 'SECOND_FACTOR_REQUIRED'
  | 'UNSUPPORTED_MEDIA'
  // Accounts.
  | 'INVALID_CODE'
  | 'TOO_MANY_ATTEMPTS'
  | 'SIGNUPS_PAUSED'
  | 'LINK_EXPIRED'
  | 'INVALID_GOOGLE_TOKEN'
  | 'EMAIL_UNAVAILABLE'
  | 'ALREADY_ENROLLED'
  // Animals and lost reports.
  | 'ANIMAL_ANONYMIZED'
  | 'ANIMAL_HAS_OPEN_REPORT'
  | 'ANIMAL_NOT_UNRESOLVED'
  | 'PHOTO_LIMIT_REACHED'
  | 'REPORT_NOT_EDITABLE'
  | 'REPORT_INCOMPLETE'
  | 'REPORT_NOT_OPEN'
  | 'REPORT_NOT_ARCHIVED'
  | 'NOT_A_DRAFT'
  | 'CONTENT_WITHDRAWN'
  | 'OUTSIDE_ACTIVE_COUNTRY'
  // Sightings.
  | 'CONTACT_REQUIRED'
  | 'CONTACT_IN_TEXT'
  | 'ANONYMOUS_POSTING_SUSPENDED'
  | 'REPORT_NOT_A_CANDIDATE'
  | 'FIELD_LOCKED_WHILE_CONFIRMED'
  | 'SIGHTING_NOT_EDITABLE'
  | 'SIGHTING_NOT_ACTIVE'
  | 'SIGHTING_NOT_AVAILABLE'
  | 'SPECIES_LOCKED'
  // Matches.
  | 'MATCH_BLOCKED'
  | 'MATCH_CLOSED'
  | 'MATCH_NOT_ACCEPTED'
  | 'ACCEPT_LIMIT_REACHED'
  | 'FIELD_NOT_OFFERED'
  | 'SPECIES_MISMATCH'
  | 'OWN_SIGHTING'
  | 'DOES_NOT_FIT'
  // Public pages and zones.
  | 'NOT_AVAILABLE'
  | 'PHONE_NOT_AVAILABLE'
  | 'AREA_TOO_LARGE'
  | 'GEOCODING_UNAVAILABLE'
  | 'ZONE_LIMIT_REACHED'
  // Shelters, transfers and adoption.
  | 'VERIFICATION_ALREADY_PENDING'
  | 'NOT_REJECTED'
  | 'ALREADY_MEMBER'
  | 'LAST_SHELTER_MEMBER'
  | 'SHELTER_NOT_AVAILABLE'
  | 'NOT_IN_SHELTER_REACH'
  | 'TRANSFER_PENDING'
  | 'TRANSFER_RESOLVED'
  | 'TRANSFER_CODE_INVALID'
  | 'FINDER_CAN_REQUEST'
  | 'SIGHTING_NOT_OWNED'
  | 'INVALID_TRANSITION'
  | 'ANIMAL_NOT_ADOPTED'
  | 'ADOPTION_CLOSED'
  // Administration.
  | 'NOT_FROZEN'
  | 'NOT_WITHDRAWN'
  | 'REASON_REQUIRED';
