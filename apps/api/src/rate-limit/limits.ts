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

/*
 * Every allowance and quota of the API is defined in this file, and each one has
 * to pass two questions before it is added: does it stop whoever abuses it, and
 * can anybody use it up to leave an innocent person without the service?
 *
 * An allowance is counted for whoever spends it. Where others can spend it too
 * (an address shared behind one connection, an inbox anybody can type, what
 * everybody shares), running out has to degrade rather than refuse: something
 * slower or later, or a part kept for whom it is meant for. `limits.test.ts`
 * says, for each of them, whose it is and who else can spend it.
 */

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
  /** Trips to Google on the web and tokens from the app. */
  googlePerOrigin: rule('google-origin', 10, HOUR),
  /** Numbers asked for before the app goes to Google, which the sheet may abandon. */
  googleNoncePerOrigin: rule('google-nonce-origin', 20, HOUR),
  signupPerOrigin: rule('signup-origin', 3, DAY),
  anonymousSightingPerHour: rule('sighting-anon-hour', 3, HOUR),
  anonymousSightingPerDay: rule('sighting-anon-day', 5, DAY),
  sightingPerAccount: rule('sighting-account', 10, DAY),
  sightingPerShelterAccount: rule('sighting-shelter', 50, DAY),
  reportPerAccount: rule('report-account', 3, DAY),
  /** Profiles created and photos uploaded to them or to reports: they are disk. */
  animalPerAccount: rule('animal-account', 10, DAY),
  photoPerAccount: rule('photo-account', 30, DAY),
  /** The same for a shelter, which arrives with every animal it already had. */
  animalPerShelter: rule('animal-shelter', 100, DAY),
  photoPerShelter: rule('photo-shelter', 300, DAY),
  /** Sightings an owner links by hand to their reports. */
  manualLinkPerAccount: rule('manual-link', 20, DAY),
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
  /** An account has a ration of its own, so that a shared network cannot use it up. */
  complaintPerAccount: rule('complaint-account', 10, DAY),
  /** The same person saying the same thing again adds nothing to the queue. */
  complaintPerTarget: rule('complaint-target', 1, 30 * DAY),
  waitlistPerOrigin: rule('waitlist-origin', 3, DAY),
  /**
   * What a shelter does that writes to somebody, all of it counted for the
   * shelter: nobody outside it can use any of it up.
   */
  invitationPerShelter: rule('shelter-invite', 20, DAY),
  handoverPerShelter: rule('shelter-handover', 5, DAY),
  adoptionCodePerShelter: rule('adoption-code', 20, DAY),
  adoptionCodePerAnimal: rule('adoption-code-animal', 5, DAY),
  /** Per shelter and address, so that one shelter cannot use up what another sends. */
  adoptionMailPerAddress: rule('adoption-mail', 3, DAY),
  /** A yes or a no writes to whoever claimed, each time it changes. */
  claimAnswerPerMatch: rule('claim-answer', 4, DAY),
  /** Guesses of the code of a profile, per account. */
  animalCodePerAccount: rule('animal-code', 10, HOUR),
  /**
   * Wrong codes typed in a row, for one address from one place, and from a place
   * whatever the addresses. The wait and the first figure are configurable.
   */
  codeAttempt: rule('code-attempt', 5, 15 * MINUTE),
  codeAttemptPerOrigin: rule('code-attempt-origin', 20, 15 * MINUTE),
  /**
   * Emails with a code or a link a day, to everybody together: what anybody can
   * use, and apart from it what is kept for known devices. Configurable.
   */
  signInMail: rule('sign-in-mail', 150, DAY),
  signInMailKept: rule('sign-in-mail-kept', 50, DAY),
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

/** The wait that follows once a rule about wrong codes is used up. */
export const lockRule = (of: Rule): Rule => ({ ...of, bucket: `${of.bucket}-lock`, limit: 1 });

/** Quotas counted from the records themselves rather than from a window of hits. */
export const QUOTAS = {
  /**
   * Going back and forth writes to whoever reported each time: it can be said,
   * taken back and said again, and then waits for the next day.
   */
  acceptsPerSightingPerDay: 2,
  /**
   * Urgent messages about one report that leave at once in a day. Anybody can report
   * a sighting from the page of a report, so past these they are grouped by the hour.
   */
  urgentAtOncePerReport: 5,
  /**
   * The few alerts a day of a zone count lost animals too, and others can fill
   * them. Past them a lost animal is not left for the summary: it leaves, with any
   * other, this long after the previous message.
   */
  lostMessagesPastTheDayEveryMinutes: 60,
  /**
   * What one account can have waiting for the administrator at once: complaints,
   * and contacts that nobody can be asked about, which go first in the queue.
   */
  complaintsWaitingPerAccount: 20,
  reviewsWaitingPerAccount: 3,
  /**
   * What an account or a shelter may hold at once, so that none of them fills the
   * disk a day at a time. A picture copied to a report or a profile counts once.
   */
  animalsPerAccount: 30,
  picturesPerAccount: 120,
  animalsPerShelter: 500,
  picturesPerShelter: 1500,
  /**
   * Emails to one address in a day that leave as they come. Past them, only the
   * first thing each account or sighting has to say that day still leaves at once,
   * so that filling an address never keeps another from being heard there; the
   * rest waits. Codes to sign in and urgent alerts to an owner have limits of
   * their own.
   */
  mailsPerAddressPerDay: 8,
  /**
   * Sightings one account confirms to one address in a day whose email leaves at
   * once. Each may be followed by up to three corrections, which never wait.
   */
  confirmedSightingsPerAccountAndAddress: 2,
  /**
   * How full the disk of the photos gets before new accounts stop, the last step of
   * the ladder. Configurable, and off while developing.
   */
  signupsPauseAtDiskPercent: 90,
} as const;
