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

/** Sliding windows. The subject of each rule is named in the key. */
export const LIMITS = {
  codePerEmail: rule('code-email', 5, HOUR),
  codePerOrigin: rule('code-origin', 10, HOUR),
  /** A reauthentication or an email change, per account. */
  codePerAccount: rule('code-account', 5, HOUR),
  googlePerOrigin: rule('google-origin', 10, HOUR),
  signupPerOrigin: rule('signup-origin', 3, DAY),
  anonymousSightingPerHour: rule('sighting-anon-hour', 3, HOUR),
  anonymousSightingPerDay: rule('sighting-anon-day', 5, DAY),
  sightingPerAccount: rule('sighting-account', 10, DAY),
  sightingPerShelterAccount: rule('sighting-shelter', 50, DAY),
  reportPerAccount: rule('report-account', 3, DAY),
  phonePerReport: rule('phone-report', 3, DAY),
  phoneDistinctReports: rule('phone-reports', 10, DAY, true),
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
} satisfies Record<string, Rule>;

/** Everything else, per origin and minute. Kept in memory: there is one API process. */
export const DEFAULT_LIMIT = rule('default', 120, MINUTE);

/**
 * Photos are counted apart: one page of a list asks for dozens of thumbnails, which
 * would otherwise use up the allowance of the requests that matter.
 */
export const MEDIA_LIMIT = rule('media', 1200, MINUTE);
