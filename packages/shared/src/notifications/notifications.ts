import type { NotificationKey } from '../domain/enums.js';

export interface NotificationRule {
  /** Never silenced and never delayed by quiet hours. */
  critical: boolean;
  /**
   * `PUSH_THEN_EMAIL` sends email only if the push is not acknowledged;
   * `BY_AVAILABILITY` sends a push if there is a subscription and email otherwise.
   */
  channels: 'EMAIL' | 'PUSH' | 'PUSH_THEN_EMAIL' | 'PUSH_AND_EMAIL' | 'BY_AVAILABILITY';
  quietHours: 'IGNORES' | 'DELAYS' | 'DIGESTS';
  grouping: 'NONE' | 'WINDOW_15M' | 'PER_DAY';
  /** Preference that turns it off; `null` if it cannot be turned off. */
  optOut: null | 'MY_REPORTS' | 'ZONE' | 'DIGEST' | 'SHELTER_MATCHES';
  /** Screen that a tap on it opens. */
  destination:
    | 'NONE'
    | 'SESSION'
    | 'OWN_REPORT'
    | 'OWN_SIGHTING'
    | 'MATCHED_SIGHTING'
    | 'PUBLIC_REPORT'
    | 'PUBLIC_SIGHTING'
    | 'ZONE_DIGEST'
    | 'SHELTER_PANEL'
    | 'SHELTER_TRANSFER'
    | 'SHELTER_SIGHTING'
    | 'SHELTER_MATCHES'
    | 'SHELTER_ANIMAL'
    | 'ADOPTION_ANIMAL'
    | 'ADMIN_SHELTER'
    | 'ADMIN_COMPLAINT'
    | 'VERIFICATION'
    | 'ANIMAL_TRANSFER'
    | 'REMOVED_CONTENT';
  /**
   * What happens when the tap comes too late: the person is offered a new code or
   * link, or lands on the screen and is told what changed since.
   */
  expiry: 'NEVER' | 'OFFERS_NEW' | 'EXPLAINS_STATE';
}

type Options = Partial<Omit<NotificationRule, 'channels' | 'destination'>>;

function rule(
  channels: NotificationRule['channels'],
  destination: NotificationRule['destination'],
  options: Options = {},
): NotificationRule {
  return {
    critical: false,
    channels,
    quietHours: 'DELAYS',
    grouping: 'NONE',
    optOut: null,
    destination,
    expiry: 'EXPLAINS_STATE',
    ...options,
  };
}

/** Email asked for or addressed to an organisation: sent at any hour. */
const email = (destination: NotificationRule['destination'], options: Options = {}) =>
  rule('EMAIL', destination, { quietHours: 'IGNORES', ...options });

/** New information for an owner about a possible sighting of their animal. */
const critical = rule('PUSH_THEN_EMAIL', 'MATCHED_SIGHTING', {
  critical: true,
  quietHours: 'IGNORES',
});

const myReports = { optOut: 'MY_REPORTS' } as const;
const zoneAlert = { quietHours: 'DIGESTS', grouping: 'WINDOW_15M', optOut: 'ZONE' } as const;

export const NOTIFICATIONS: Record<NotificationKey, NotificationRule> = {
  LOGIN_CODE: email('NONE', { expiry: 'OFFERS_NEW' }),
  LOGIN_LINK: email('SESSION', { expiry: 'OFFERS_NEW' }),
  ACCOUNT_DELETED_SUMMARY: email('NONE', { expiry: 'NEVER' }),
  SIGHTING_LINKED: critical,
  STRONG_MATCH: critical,
  REPORT_REMINDER: rule('PUSH_AND_EMAIL', 'OWN_REPORT', myReports),
  REPORT_ARCHIVED: rule('PUSH_AND_EMAIL', 'OWN_REPORT', myReports),
  LINKED_SIGHTING_UPDATED: rule('PUSH', 'MATCHED_SIGHTING', {
    ...myReports,
    grouping: 'WINDOW_15M',
  }),
  SIGHTING_MAGIC_LINK: email('OWN_SIGHTING'),
  SIGHTING_CONFIRMED: rule('BY_AVAILABILITY', 'OWN_SIGHTING'),
  SIGHTING_CONFIRMATION_REVERTED: rule('BY_AVAILABILITY', 'OWN_SIGHTING'),
  REPORT_CLOSED_THANKS: rule('BY_AVAILABILITY', 'PUBLIC_REPORT'),
  CUSTODY_CHECK: rule('BY_AVAILABILITY', 'OWN_SIGHTING'),
  TRANSFER_RESOLVED: rule('BY_AVAILABILITY', 'OWN_SIGHTING'),
  ANIMAL_NOW_AT_SHELTER: rule('PUSH_AND_EMAIL', 'MATCHED_SIGHTING'),
  ZONE_NEW_REPORT: rule('PUSH', 'PUBLIC_REPORT', zoneAlert),
  ZONE_NEW_SIGHTING: rule('PUSH', 'PUBLIC_SIGHTING', zoneAlert),
  ZONE_QUIET_DIGEST: rule('PUSH', 'ZONE_DIGEST', { optOut: 'DIGEST' }),
  SHELTER_MEMBER_INVITE: email('SHELTER_PANEL'),
  TRANSFER_REQUESTED: email('SHELTER_TRANSFER'),
  SHELTER_CLAIM_REQUESTED: email('SHELTER_SIGHTING'),
  SHELTER_CLAIM_ANSWERED: rule('BY_AVAILABILITY', 'MATCHED_SIGHTING', { quietHours: 'IGNORES' }),
  SHELTER_REPORT_MATCH: email('SHELTER_MATCHES', {
    grouping: 'WINDOW_15M',
    optOut: 'SHELTER_MATCHES',
  }),
  SHELTER_ANIMAL_RECLAIMED: email('SHELTER_ANIMAL', { expiry: 'NEVER' }),
  SHELTER_ADOPTION_INTEREST: email('ADOPTION_ANIMAL'),
  SHELTER_FROZEN: email('ADMIN_SHELTER'),
  VERIFICATION_RESOLVED: email('VERIFICATION'),
  ADOPTION_TRANSFER_CODE: email('ANIMAL_TRANSFER'),
  ADMIN_ACCOUNT_FLAGGED: email('ADMIN_COMPLAINT', { grouping: 'PER_DAY' }),
  CONTENT_REMOVED: rule('PUSH_AND_EMAIL', 'REMOVED_CONTENT'),
  // An animal is lost meanwhile: neither waits for the morning.
  CONTACT_PERMISSION_REQUESTED: rule('BY_AVAILABILITY', 'OWN_SIGHTING', { quietHours: 'IGNORES' }),
  CONTACT_PERMISSION_GRANTED: rule('BY_AVAILABILITY', 'MATCHED_SIGHTING', {
    quietHours: 'IGNORES',
  }),
};

export const NOTIFICATION_TIMING = {
  /** Time given to the finder to link the pair before the match announces it. */
  strongMatchDelayMinutes: 2,
  /** Time a critical push has to be acknowledged before the email goes out. */
  criticalEmailAfterMinutes: 3,
  groupingWindowMinutes: 15,
  /** Zone alerts per person and day. The quiet hours digest does not count. */
  zoneAlertsPerDay: { default: 3, max: 10 },
} as const;
