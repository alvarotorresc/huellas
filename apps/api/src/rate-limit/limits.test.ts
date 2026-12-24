// Every allowance and quota there is, whose it is and who else can spend it. A new
// one does not pass until it is written down here, with what an innocent person is
// left with when somebody else has used it up.
import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { limits, NOTIFICATION_TIMING } from '@huellas/shared';
import { describe, expect, it } from 'vitest';
import { DEFAULT_LIMIT, LIMITS, MEDIA_LIMIT, QUOTAS } from './limits.js';

/** Who it is counted for, and `null` when nobody but them can spend it. */
type Entry = [whose: string, others: null | [who: string, leftWith: string]];

const own = (whose: string): Entry => [whose, null];

const SAME_CONNECTION = 'whoever shares its connection';
const ELSEWHERE = 'the same from another connection, or a day later';

const WINDOWS: Record<keyof typeof LIMITS, Entry> = {
  codePerEmailAndOrigin: ['an address typed from a connection', [SAME_CONNECTION, ELSEWHERE]],
  codePerOrigin: ['a connection', [SAME_CONNECTION, ELSEWHERE]],
  codePerOriginDay: ['a connection', [SAME_CONNECTION, 'Google, or another connection']],
  keptPerInbox: own('an inbox, on devices that signed in to it'),
  keptPerOrigin: ['a connection', [SAME_CONNECTION, 'what anybody gets']],
  codePerDevice: own('a device that signed in before'),
  codePerAccount: own('an account'),
  codePerInbox: ['an inbox', ['anybody who types it', 'one email of each kind an hour']],
  codePerInboxDay: ['an inbox', ['anybody who types it', 'one email of each kind an hour']],
  codeTrickle: ['an inbox', ['anybody who types it', 'the code already in the inbox']],
  codePerNewEmail: ['an address', ['anybody signed in who types it', 'the same an hour later']],
  codeWithoutCaptcha: ['a connection', [SAME_CONNECTION, 'the same with a captcha']],
  wrongCodes: ['an address', ['anybody who types it', 'devices it has used, and the link']],
  wrongCodesWithKnownDevice: own('an address on devices that signed in to it'),
  wrongCodesBeforeWarning: ['an address', ['anybody who types it', 'the link it asks for']],
  googlePerOrigin: ['a connection', [SAME_CONNECTION, 'signing in by email']],
  googleNoncePerOrigin: ['a connection', [SAME_CONNECTION, 'signing in by email']],
  signupPerOrigin: ['a connection', [SAME_CONNECTION, ELSEWHERE]],
  anonymousSightingPerHour: ['a connection', [SAME_CONNECTION, 'publishing with an account']],
  anonymousSightingPerDay: ['a connection', [SAME_CONNECTION, 'publishing with an account']],
  sightingPerAccount: own('an account'),
  sightingPerShelterAccount: own('a member of a shelter'),
  reportPerAccount: own('an account'),
  animalPerAccount: own('an account'),
  photoPerAccount: own('an account'),
  animalPerShelter: own('a shelter, spent by its members'),
  photoPerShelter: own('a shelter, spent by its members'),
  manualLinkPerAccount: own('an account'),
  phonePerReport: ['a connection', [SAME_CONNECTION, ELSEWHERE]],
  phoneDistinctReports: ['a connection', [SAME_CONNECTION, ELSEWHERE]],
  phonesEveryone: ['everybody', ['anybody', 'the first number a connection asks for']],
  interestPerOrigin: ['a connection', [SAME_CONNECTION, ELSEWHERE]],
  interestPerAnimal: ['a connection and an animal', [SAME_CONNECTION, ELSEWHERE]],
  complaintPerOrigin: ['a connection', [SAME_CONNECTION, 'complaining with an account']],
  complaintPerAccount: own('an account'),
  complaintPerTarget: own('whoever complains, about one thing'),
  waitlistPerOrigin: ['a connection', [SAME_CONNECTION, ELSEWHERE]],
  invitationPerShelter: own('a shelter, spent by its members'),
  handoverPerShelter: own('a shelter, spent by its members'),
  adoptionCodePerShelter: own('a shelter, spent by its members'),
  adoptionCodePerAnimal: own('an animal of a shelter, spent by its members'),
  adoptionMailPerAddress: own('a shelter and one address, spent by its members'),
  claimAnswerPerMatch: own('a claim, spent by the members of the shelter'),
  animalCodePerAccount: own('an account'),
  codeAttempt: ['an address from a connection', [SAME_CONNECTION, 'its link, or a known device']],
  codeAttemptPerOrigin: ['a connection', [SAME_CONNECTION, 'its link, or a known device']],
  magicLinkPerSighting: [
    'a sighting',
    ['anybody who knows the address it left', 'the links that reached that inbox'],
  ],
  magicLinkPerOrigin: ['a connection', [SAME_CONNECTION, ELSEWHERE]],
  codeSearch: ['a connection', [SAME_CONNECTION, 'the same a minute later']],
  explore: ['a connection', [SAME_CONNECTION, 'the same a minute later']],
  geocoding: ['a connection', [SAME_CONNECTION, 'placing the pin on the map']],
  secondFactor: own('a session of the administrator'),
  totpFailures: own('the account of the administrator, signed in'),
  totpWhileFailing: own('the account of the administrator, signed in'),
  signInMail: [
    'everybody',
    ['anybody, a little per connection', 'the part kept for known devices'],
  ],
  signInMailKept: [
    'everybody on a device that signed in before',
    ['anybody with accounts, a little per connection', 'what anybody can use'],
  ],
};

const requests: Record<'default' | 'media', Entry> = {
  default: ['a connection', [SAME_CONNECTION, 'the same a minute later']],
  media: ['a connection', [SAME_CONNECTION, 'the same a minute later']],
};

const RECORDS: Record<keyof typeof QUOTAS | 'contactsPerDay' | 'zonePerDay' | 'zones', Entry> = {
  acceptsPerSightingPerDay: own('the owner of a report, for one sighting'),
  urgentAtOncePerReport: [
    'a report',
    ['anybody who sees an animal', 'one message an hour, about whatever still stands'],
  ],
  complaintsWaitingPerAccount: own('an account'),
  reviewsWaitingPerAccount: own('an account'),
  animalsPerAccount: own('an account'),
  picturesPerAccount: own('an account'),
  animalsPerShelter: own('a shelter, spent by its members'),
  picturesPerShelter: own('a shelter, spent by its members'),
  mailsPerAddressPerDay: [
    'an address',
    ['anybody who writes it in', 'the first thing each other account or sighting says, at once'],
  ],
  confirmedSightingsPerAccountAndAddress: own('the owner of a report, for one address'),
  signupsPauseAtDiskPercent: [
    'everybody',
    ['whatever fills the disk', 'accounts that exist, and reporting without one'],
  ],
  contactsPerDay: own('an account and its address'),
  zonePerDay: [
    'a person and their zones',
    ['anybody who publishes nearby', 'lost animals all the same, within the hour; sightings later'],
  ],
  lostMessagesPastTheDayEveryMinutes: [
    'a person and their zones',
    ['anybody who publishes nearby', 'one message an hour, about every lost animal left'],
  ],
  zones: own('an account'),
};

describe('every allowance and quota', () => {
  const all = { ...WINDOWS, ...requests, ...RECORDS };

  it('has an owner written down', () => {
    expect(Object.keys(WINDOWS).sort()).toEqual(Object.keys(LIMITS).sort());
    expect(Object.keys(RECORDS)).toEqual(expect.arrayContaining(Object.keys(QUOTAS)));
    expect([DEFAULT_LIMIT.bucket, MEDIA_LIMIT.bucket]).toEqual(Object.keys(requests));
    expect(limits.acceptedMatchesPerDay).toBeGreaterThan(0);
    expect(limits.alertZonesPerUser).toBeGreaterThan(0);
    expect(NOTIFICATION_TIMING.zoneAlertsPerDay.default).toBeGreaterThan(0);
  });

  it('says what is left to whoever did not spend it', () => {
    for (const [name, [whose, others]] of Object.entries(all)) {
      expect(whose, name).toBeTruthy();
      if (others) expect(others.every(Boolean), name).toBe(true);
    }
  });

  it('is defined in one file', async () => {
    const sources = fileURLToPath(new URL('..', import.meta.url));
    const files = (await readdir(sources, { recursive: true })).filter(
      (file) =>
        file.endsWith('.ts') &&
        !file.endsWith('.test.ts') &&
        !file.startsWith('generated/') &&
        !file.includes('testing/') &&
        file !== 'rate-limit/limits.ts',
    );
    const elsewhere: string[] = [];
    for (const file of files) {
      const text = await readFile(`${sources}/${file}`, 'utf8');
      if (/bucket:\s*['"`]/.test(text)) elsewhere.push(file);
    }

    expect(elsewhere).toEqual([]);
  });
});
