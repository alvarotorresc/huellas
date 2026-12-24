import { AppError } from './app-error.js';
import type { ApiErrorCode } from './error-codes.js';

interface Answer {
  status: number;
  code: ApiErrorCode;
}

const invalid: Answer = { status: 400, code: 'VALIDATION_ERROR' };
const conflict: Answer = { status: 409, code: 'CONFLICT' };
const invalidTransition: Answer = { status: 409, code: 'INVALID_TRANSITION' };
const anonymized: Answer = { status: 409, code: 'ANIMAL_ANONYMIZED' };

/**
 * What the client is told when the database refuses a write, by the name of the
 * constraint. `null` means no request should get that far: it is a defect in a
 * service and answers 500. A test compares this list with the database, so a new
 * constraint needs a decision here.
 *
 * Services check first and give better details; this is the net under them.
 */
export const CONSTRAINT_ERRORS: Readonly<Record<string, Answer | null>> = {
  // Users and sessions.
  ck_users_deleted_is_blank: null,
  ck_users_email_lowercase: null,
  ck_users_quiet_hours: invalid,
  ck_users_zone_alert_cap: invalid,
  uq_users_single_admin: null,
  users_email_key: { status: 409, code: 'EMAIL_UNAVAILABLE' },
  users_google_subject_key: conflict,
  device_sessions_token_hash_key: null,
  device_sessions_token_family_hash_key: null,
  known_devices_token_hash_key: null,

  // Animals.
  ck_animals_anonymized: null,
  ck_animals_chip_format: invalid,
  ck_animals_collar_color: invalid,
  ck_animals_max_colors: invalid,
  ck_animals_shelter_state: null,
  ck_animals_withdrawn_not_offered: { status: 409, code: 'CONTENT_WITHDRAWN' },
  trg_animals_anonymized_inert: anonymized,
  trg_animals_reclaimed_is_final: invalidTransition,
  trg_owners_not_on_anonymized: anonymized,

  // Lost reports.
  ck_reports_anonymized: null,
  ck_reports_chip_format: invalid,
  ck_reports_close_fields: null,
  ck_reports_collar_color: invalid,
  ck_reports_live_has_owner: null,
  ck_reports_location_pairs: null,
  ck_reports_location_present: { status: 409, code: 'REPORT_INCOMPLETE' },
  ck_reports_location_range: invalid,
  ck_reports_lost_before_published: invalid,
  ck_reports_max_colors: invalid,
  ck_reports_phone_key: null,
  ck_reports_public_zone_contains_point: null,
  ck_reports_published_complete: { status: 409, code: 'REPORT_INCOMPLETE' },
  ck_reports_reminders: null,
  // Taken down by the administration: only it puts it back.
  ck_reports_withdrawn_not_open: { status: 409, code: 'CONTENT_WITHDRAWN' },
  lost_reports_resolving_match_id_key: null,
  trg_public_point_frozen: null,
  trg_reports_resolving_match: invalid,
  trg_reports_transition: invalidTransition,
  uq_reports_one_open_per_animal: { status: 409, code: 'ANIMAL_HAS_OPEN_REPORT' },

  // Sightings and contacts.
  ck_contacts_email_digest: null,
  ck_contacts_phone_or_email: { status: 400, code: 'CONTACT_REQUIRED' },
  ck_sightings_anonymized: null,
  ck_sightings_chip_format: invalid,
  ck_sightings_close_fields: null,
  ck_sightings_collar_color: invalid,
  ck_sightings_current_location: invalid,
  ck_sightings_location_pairs: null,
  ck_sightings_location_present: null,
  ck_sightings_location_range: invalid,
  ck_sightings_max_colors: invalid,
  ck_sightings_no_marks_seen: invalid,
  ck_sightings_occurred_before_published: invalid,
  ck_sightings_public_zone_contains_point: null,
  ck_sightings_shelter_custody: null,
  ck_sightings_withdrawn: null,
  trg_custody_requires_contact: { status: 400, code: 'CONTACT_REQUIRED' },
  trg_sightings_restore_previous: null,
  trg_sightings_species_frozen: { status: 409, code: 'SPECIES_LOCKED' },
  trg_sightings_transition: invalidTransition,
  uq_magic_links_one_live: conflict,

  // What a shelter says it needs.
  ck_shelter_needs_detail: invalid,
  ck_shelter_needs_position: invalid,
  ck_shelter_needs_title: invalid,

  // Matches and reveals.
  ck_matches_blocked: null,
  ck_matches_holds_sighting: null,
  ck_matches_points: null,
  ck_matches_score: null,
  ck_reveals_admin_no_quota: null,
  ck_reveals_admin_reason: { status: 400, code: 'REASON_REQUIRED' },
  ck_reveals_daily_limit: { status: 429, code: 'ACCEPT_LIMIT_REACHED' },
  ck_reveals_quota_fields: null,
  matches_sighting_id_lost_report_id_key: conflict,
  trg_decisions_append_only: null,
  trg_matches_accept_live_sighting: { status: 409, code: 'SIGHTING_NOT_AVAILABLE' },
  trg_matches_accept_open_report: { status: 409, code: 'REPORT_NOT_OPEN' },
  trg_matches_blocked_while_accepted: { status: 409, code: 'MATCH_BLOCKED' },
  trg_matches_closed_is_final: { status: 409, code: 'MATCH_CLOSED' },
  // The service asks the shelter first: reaching the database is a defect.
  trg_matches_confirmed_by_shelter: null,
  ck_shelter_claims_answered: null,
  trg_matches_not_own: { status: 409, code: 'OWN_SIGHTING' },
  trg_matches_pair_immutable: null,
  trg_matches_same_species: { status: 409, code: 'SPECIES_MISMATCH' },
  ck_contact_requests_answered: null,
  ck_contact_requests_expires_later: null,
  // Two questions about one pair at once: the second finds it already asked.
  contact_requests_match_id_key: conflict,
  trg_reveals_first_takes_slot: null,
  trg_reveals_immutable: null,
  trg_reveals_requires_accepted_match: { status: 409, code: 'MATCH_NOT_ACCEPTED' },
  uq_matches_one_accepted_per_sighting: { status: 409, code: 'MATCH_BLOCKED' },
  // Two requests at once. The reveal retries before it reaches the client.
  uq_reveals_first_per_match: conflict,
  uq_reveals_quota_slot: conflict,

  // Shelters, members, transfers and adoption.
  ck_members_active_has_user: null,
  ck_members_invited_has_email: null,
  ck_members_removed_at: null,
  ck_shelters_location_range: invalid,
  ck_transfers_expiry_only_sighting: null,
  ck_transfers_resolved_at: null,
  ck_transfers_shape: null,
  ck_transfers_shelter_opened: null,
  ck_transfers_single_use_code: null,
  ck_verifications_approved_has_shelter: null,
  ck_verifications_rejection_reason: { status: 400, code: 'REASON_REQUIRED' },
  transfers_code_hash_key: null,
  ck_shelter_changes_answered: null,
  ck_shelter_changes_reason: { status: 400, code: 'REASON_REQUIRED' },
  // Two members changing it at once: the second finds one already waiting.
  uq_shelter_changes_one_pending: conflict,
  trg_interests_adoptable: { status: 409, code: 'ADOPTION_CLOSED' },
  trg_shelter_not_verified: { status: 403, code: 'FORBIDDEN' },
  trg_transfers_resolved_is_final: { status: 409, code: 'TRANSFER_RESOLVED' },
  trg_transfers_shelter_opened_only_unreachable: { status: 409, code: 'FINDER_CAN_REQUEST' },
  trg_transfers_start_requested: null,
  trg_verifications_transition: invalidTransition,
  uq_members_one_current: { status: 409, code: 'ALREADY_MEMBER' },
  uq_members_one_invite: { status: 409, code: 'ALREADY_MEMBER' },
  uq_transfers_one_pending_animal: { status: 409, code: 'TRANSFER_PENDING' },
  uq_transfers_one_pending_sighting: { status: 409, code: 'TRANSFER_PENDING' },
  uq_verifications_one_pending: { status: 409, code: 'VERIFICATION_ALREADY_PENDING' },
  verification_requests_shelter_id_key: null,

  // Zones, notifications, complaints, codes, photos and administration.
  alert_zones_user_id_slot_key: conflict,
  ck_audit_contact_read_reason: { status: 400, code: 'REASON_REQUIRED' },
  ck_complaints_one_target: invalid,
  ck_complaints_resolved_at: null,
  ck_complaints_system: null,
  ck_notifications_critical: null,
  ck_notifications_one_recipient: null,
  ck_photos_focal_point: invalid,
  ck_photos_one_owner: null,
  ck_photos_position: { status: 409, code: 'PHOTO_LIMIT_REACHED' },
  ck_photos_sensitive_only_sighting: invalid,
  ck_short_codes_alphabet: null,
  ck_suspensions_lifted_at: null,
  ck_suspensions_period: invalid,
  ck_suspensions_scope: invalid,
  ck_zones_location_range: invalid,
  ck_zones_max_three: { status: 409, code: 'ZONE_LIMIT_REACHED' },
  ck_zones_radius: invalid,
  ck_zone_alerts_one_subject: null,
  ck_zone_fanouts_one_subject: null,
  // Written by the database and the clocks, which skip what is already there.
  zone_alerts_user_id_lost_report_id_key: null,
  zone_alerts_user_id_sighting_id_key: null,
  zone_fanouts_lost_report_id_key: null,
  zone_fanouts_sighting_id_key: null,
  notifications_dedupe_key_channel_key: null,
  photos_animal_id_position_key: conflict,
  photos_lost_report_id_position_key: conflict,
  photos_sighting_id_position_key: conflict,
  short_codes_animal_id_key: null,
  short_codes_lost_report_id_key: null,
  signup_waitlist_entries_email_digest_key: null,
  trg_audit_append_only: null,
  trg_short_codes_needs_target: null,
  trg_short_codes_never_reused: null,
  uq_complaints_system_per_day: null,
};

interface DriverFailure {
  originalCode?: string;
  originalMessage?: string;
  constraint?: { index?: string };
}

interface PrismaFailure {
  name?: string;
  cause?: DriverFailure;
  meta?: { driverAdapterError?: { cause?: DriverFailure } };
}

/** Integrity violations of PostgreSQL: unique, check and foreign key among them. */
const INTEGRITY_CLASS = '23';

/**
 * Name of the constraint or trigger that refused a write, when that is why `error`
 * was thrown. Services use it to retry or to answer something more precise.
 */
export function violatedConstraint(error: unknown): string | undefined {
  if (!(error instanceof Error)) {
    return undefined;
  }
  // Prisma wraps the driver's error, except when the failure comes from COMMIT,
  // which is where deferred triggers fire.
  const { name, cause, meta } = error as PrismaFailure;
  const failure =
    meta?.driverAdapterError?.cause ?? (name === 'DriverAdapterError' ? cause : undefined);
  if (!failure?.originalCode?.startsWith(INTEGRITY_CLASS)) {
    return undefined;
  }
  // A name leads the message of a trigger and appears in the others, whatever
  // language and quotes the server uses.
  const message = failure.originalMessage ?? '';
  return (
    failure.constraint?.index ??
    /^(trg_\w+):/.exec(message)?.[1] ??
    /\b((?:ck|uq)_\w+|\w+_(?:key|pkey|fkey))\b/.exec(message)?.[1]
  );
}

/** The expected failure behind a refused write, or nothing if it is a defect. */
export function fromConstraintViolation(error: unknown): AppError | undefined {
  const name = violatedConstraint(error);
  const answer = name === undefined ? undefined : CONSTRAINT_ERRORS[name];
  return answer ? new AppError(answer.code, answer.status) : undefined;
}
