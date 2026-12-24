import { describe, expect, it } from 'vitest';
import { appConfig } from '../app-config.js';
import { NOTIFICATION_KEYS } from '../domain/enums.js';
import type { NotificationKey } from '../domain/enums.js';
import { NOTIFICATION_TEXTS, WARNING_TEXTS, formatText } from '../i18n/index.js';
import type { PushKey, PushText } from '../i18n/index.js';
import { criticalDedupeKey, dedupeKey } from './dedupe.js';
import { NOTIFICATIONS, NOTIFICATION_TIMING } from './notifications.js';

// Key: channel, quiet hours, grouping and the preference that turns it off.
const EXPECTED = `
  LOGIN_CODE                     EMAIL           IGNORES -          -
  LOGIN_LINK                     EMAIL           IGNORES -          -
  ACCOUNT_DELETED_SUMMARY        EMAIL           IGNORES -          -
  SIGHTING_LINKED                PUSH_THEN_EMAIL IGNORES -          -
  STRONG_MATCH                   PUSH_THEN_EMAIL IGNORES -          -
  REPORT_REMINDER                PUSH_AND_EMAIL  DELAYS  -          MY_REPORTS
  REPORT_ARCHIVED                PUSH_AND_EMAIL  DELAYS  -          MY_REPORTS
  LINKED_SIGHTING_UPDATED        PUSH            DELAYS  WINDOW_15M MY_REPORTS
  SIGHTING_MAGIC_LINK            EMAIL           IGNORES -          -
  SIGHTING_CONFIRMED             BY_AVAILABILITY DELAYS  -          -
  SIGHTING_CONFIRMATION_REVERTED BY_AVAILABILITY DELAYS  -          -
  REPORT_CLOSED_THANKS           BY_AVAILABILITY DELAYS  -          -
  CUSTODY_CHECK                  BY_AVAILABILITY DELAYS  -          -
  TRANSFER_RESOLVED              BY_AVAILABILITY DELAYS  -          -
  ANIMAL_NOW_AT_SHELTER          PUSH_AND_EMAIL  DELAYS  -          -
  ZONE_NEW_REPORT                PUSH            DIGESTS WINDOW_15M ZONE
  ZONE_NEW_SIGHTING              PUSH            DIGESTS WINDOW_15M ZONE
  ZONE_QUIET_DIGEST              PUSH            DELAYS  -          DIGEST
  SHELTER_MEMBER_INVITE          EMAIL           IGNORES -          -
  TRANSFER_REQUESTED             EMAIL           IGNORES -          -
  SHELTER_CLAIM_REQUESTED        EMAIL           IGNORES -          -
  SHELTER_CLAIM_ANSWERED         BY_AVAILABILITY IGNORES -          -
  SHELTER_REPORT_MATCH           EMAIL           IGNORES WINDOW_15M SHELTER_MATCHES
  SHELTER_ANIMAL_RECLAIMED       EMAIL           IGNORES -          -
  SHELTER_ADOPTION_INTEREST      EMAIL           IGNORES -          -
  SHELTER_FROZEN                 EMAIL           IGNORES -          -
  VERIFICATION_RESOLVED          EMAIL           IGNORES -          -
  ADOPTION_TRANSFER_CODE         EMAIL           IGNORES -          -
  ADMIN_ACCOUNT_FLAGGED          EMAIL           IGNORES PER_DAY    -
  CONTENT_REMOVED                PUSH_AND_EMAIL  DELAYS  -          -
  CONTACT_PERMISSION_REQUESTED   BY_AVAILABILITY IGNORES -          -
  CONTACT_PERMISSION_GRANTED     BY_AVAILABILITY IGNORES -          -
`
  .trim()
  .split('\n')
  .map((line) => line.trim().split(/\s+/) as [NotificationKey, string, string, string, string]);

describe('NOTIFICATIONS', () => {
  it('should cover every key', () => {
    const keys = [...NOTIFICATION_KEYS].sort();

    expect(Object.keys(NOTIFICATIONS).sort()).toEqual(keys);
    expect(EXPECTED.map(([key]) => key).sort()).toEqual(keys);
  });

  it.each(EXPECTED)('should deliver %s as agreed', (key, channels, quiet, grouping, optOut) => {
    expect(NOTIFICATIONS[key]).toMatchObject({
      channels,
      quietHours: quiet,
      grouping: grouping === '-' ? 'NONE' : grouping,
      optOut: optOut === '-' ? null : optOut,
    });
  });

  it('should mark as critical only the two that report a possible sighting', () => {
    const critical = NOTIFICATION_KEYS.filter((key) => NOTIFICATIONS[key].critical);

    expect(critical).toEqual(['SIGHTING_LINKED', 'STRONG_MATCH']);
    for (const key of critical) {
      expect(NOTIFICATIONS[key]).toMatchObject({ optOut: null, grouping: 'NONE' });
    }
  });

  it('should open a screen from every message but the code and the goodbye', () => {
    const withoutScreen = NOTIFICATION_KEYS.filter(
      (key) => NOTIFICATIONS[key].destination === 'NONE',
    );

    expect(withoutScreen).toEqual(['LOGIN_CODE', 'ACCOUNT_DELETED_SUMMARY']);
  });

  it('should keep the agreed timing', () => {
    expect(NOTIFICATION_TIMING).toEqual({
      strongMatchDelayMinutes: 2,
      criticalEmailAfterMinutes: 3,
      groupingWindowMinutes: 15,
      zoneAlertsPerDay: { default: 3, max: 10 },
    });
  });
});

const PARAMS = {
  brand: appConfig.displayName,
  code: 'H-7K2QX',
  count: 3,
  details: 'persona@example.com',
  link: 'https://example.org/e',
  lost: 1,
  name: 'Toby',
  reason: 'motivo',
  score: 90,
  seen: 2,
  shelter: 'Refugio de prueba',
  species: 'perro',
  zone: 'Casa',
  zones: 'Casa',
};

const messages = (texts: object): PushText[] =>
  'title' in texts ? [texts as PushText] : (Object.values(texts) as PushText[]);

const PUSHED = Object.keys(NOTIFICATION_TEXTS.es) as PushKey[];
const written = PUSHED.flatMap((key) => messages(NOTIFICATION_TEXTS.es[key]));
const wording = ({ title, body, bodyWithoutPhoto = '' }: PushText) =>
  `${title} ${body} ${bodyWithoutPhoto}`;

describe('push texts', () => {
  it('should word every key that can go by push, and no other', () => {
    const pushable = NOTIFICATION_KEYS.filter((key) => NOTIFICATIONS[key].channels !== 'EMAIL');

    expect([...PUSHED].sort()).toEqual(pushable.sort());
  });

  it.each(PUSHED)('should write %s with values that exist', (key) => {
    for (const message of messages(NOTIFICATION_TEXTS.es[key])) {
      expect(formatText(wording(message), PARAMS)).not.toContain(appConfig.displayName);
    }
  });

  it('should offer at most two buttons, with words short enough for one', () => {
    for (const { actions = [] } of written) {
      expect(actions.length).toBeLessThanOrEqual(2);
      for (const label of actions) expect(label.length).toBeLessThanOrEqual(20);
    }
  });

  it('should never say on a locked screen why something was taken down', () => {
    for (const message of messages(NOTIFICATION_TEXTS.es.CONTENT_REMOVED)) {
      expect(wording(message)).not.toContain('{reason}');
    }
  });

  it('should always speak of money with the same sentence', () => {
    const spoken = written
      .map(({ body }) => body)
      .filter((body) => /dinero|pag(ar|ues)/.test(body));

    expect(spoken).toHaveLength(2);
    for (const body of spoken) expect(body).toContain(WARNING_TEXTS.es.SCAM_WARNING);
  });
});

describe('dedupeKey', () => {
  const about = { recipient: 'user-1', entity: 'report-1' };

  it('should identify a message by key, recipient and entity', () => {
    expect(dedupeKey('REPORT_ARCHIVED', about)).toBe('REPORT_ARCHIVED:user-1:report-1');
  });

  it('should tell apart the times something happens again', () => {
    const first = dedupeKey('REPORT_REMINDER', { ...about, occurrence: '1-1' });
    const second = dedupeKey('REPORT_REMINDER', { ...about, occurrence: '1-2' });

    expect(first).toBe('REPORT_REMINDER:user-1:report-1:1-1');
    expect(second).not.toBe(first);
  });

  it.each(['SIGHTING_LINKED', 'STRONG_MATCH'] as const)(
    'should refuse %s, which is identified by its pair',
    (key) => {
      expect(() => dedupeKey(key, about)).toThrow('criticalDedupeKey');
    },
  );

  it('should give both critical messages the same key for a pair', () => {
    expect(criticalDedupeKey('user-1', 'report-1', 'sighting-1')).toBe(
      'CRITICAL:user-1:report-1:sighting-1',
    );
    expect(criticalDedupeKey('user-1', 'report-1', 'sighting-2')).not.toBe(
      criticalDedupeKey('user-1', 'report-1', 'sighting-1'),
    );
  });
});
