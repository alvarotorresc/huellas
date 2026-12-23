export interface Rule {
  bucket: string;
  limit: number;
  windowSeconds: number;
  /** Counts different objects instead of requests. */
  distinct?: boolean;
}

const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

function rule(bucket: string, limit: number, windowSeconds: number, distinct?: boolean): Rule {
  return { bucket, limit, windowSeconds, ...(distinct && { distinct }) };
}

/**
 * What a whole IPv6 site gets, as a multiple of what one address does: a home
 * holds thousands of /64 networks, and a mobile carrier shares a /48 among many.
 */
export const SITE_SHARE = 3;

/** Sliding windows. The subject of each rule is named in the key. */
export const LIMITS = {
  /** Asking for a code or a link. Per email and origin, so nobody spends another's. */
  codePerEmailAndOrigin: rule('code-email-origin', 5, HOUR),
  codePerOrigin: rule('code-origin', 10, HOUR),
  /**
   * Emails one network may cause in a day from unknown devices, so that no single
   * one spends what everybody shares.
   */
  codePerOriginDay: rule('code-origin-day', 20, DAY),
  /**
   * How much of the part kept for known devices one address or one network takes.
   * Past it they are served like anybody else, never refused for this.
   */
  keptPerInbox: rule('code-kept-inbox', 5, DAY),
  keptPerOrigin: rule('code-kept-origin', 5, DAY),
  /** A device that has signed in before has a ration of its own. */
  codePerDevice: rule('code-device', 5, HOUR),
  /** A reauthentication or an email change, per account. */
  codePerAccount: rule('code-account', 5, HOUR),
  /** Emails one inbox gets from unknown devices. Past either, they trickle. */
  codePerInbox: rule('code-inbox', 10, HOUR),
  codePerInboxDay: rule('code-inbox-day', 20, DAY),
  /** What still leaves after that, of codes and of links. */
  codeTrickle: rule('code-inbox-recent', 1, HOUR),
  /** The same for the address somebody wants to change to. */
  codePerNewEmail: rule('code-new-email', 5, HOUR),
  /** Above this many emails in the hour, an origin solves a captcha. */
  codeWithoutCaptcha: rule('code-origin', 2, HOUR),
  /**
   * Wrong codes of one address a day. Unknown devices stop at twenty; known ones
   * can go five further, so strangers never use up what is theirs. However many
   * devices there are, nobody gets past twenty-five.
   */
  wrongCodes: rule('code-failed-day', 20, DAY),
  wrongCodesWithKnownDevice: rule('code-failed-day', 25, DAY),
  wrongCodesBeforeWarning: rule('code-warning', 1, DAY),
  googlePerOrigin: rule('google-origin', 10, HOUR),
  signupPerOrigin: rule('signup-origin', 3, DAY),
  anonymousSightingPerHour: rule('sighting-anon-hour', 3, HOUR),
  anonymousSightingPerDay: rule('sighting-anon-day', 5, DAY),
  sightingPerAccount: rule('sighting-account', 10, DAY),
  sightingPerShelterAccount: rule('sighting-shelter', 50, DAY),
  reportPerAccount: rule('report-account', 3, DAY),
  phonePerReport: rule('phone-report', 3, DAY),
  phoneDistinctReports: rule('phone-reports', 10, DAY, true),
  /**
   * Numbers given in a day to everybody together, counting each network and report
   * once. Past it a network still gets the first one it asks for. The limit is
   * configurable.
   */
  phonesEveryone: rule('phone-everyone', 500, DAY, true),
  interestPerOrigin: rule('interest-origin', 3, DAY),
  interestPerAnimal: rule('interest-animal', 1, DAY),
  complaintPerOrigin: rule('complaint-origin', 5, DAY),
  magicLinkPerSighting: rule('magic-sighting', 3, DAY),
  magicLinkPerOrigin: rule('magic-origin', 5, DAY),
  codeSearch: rule('code-search', 20, MINUTE),
  explore: rule('explore', 60, MINUTE),
  /** Apart from `explore`: typing an address must not use up the map. */
  geocoding: rule('geocoding', 60, MINUTE),
  secondFactor: rule('second-factor', 5, 15 * MINUTE),
  /** Wrong authenticator codes since the last right one. */
  totpFailures: rule('totp-failed', 10, 30 * DAY),
  /** Once that many are reached, one more guess a day. */
  totpWhileFailing: rule('totp-locked', 1, DAY),
} satisfies Record<string, Rule>;

/** Everything else, per origin and minute. Kept in memory: there is one API process. */
export const DEFAULT_LIMIT = rule('default', 120, MINUTE);

/**
 * Photos are counted apart: one page of a list asks for dozens of thumbnails, which
 * would otherwise use up the allowance of the requests that matter.
 */
export const MEDIA_LIMIT = rule('media', 1200, MINUTE);
