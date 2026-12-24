import { describe, expect, it } from 'vitest';
import { REPORT_STATUSES, SIGHTING_STATUSES } from './enums.js';
import { isReportPublic, isShelterPublic, isSightingPublic } from './visibility.js';
import type { ShelterVisibilityInput } from './visibility.js';

const NOW = new Date('2026-06-30T12:00:00Z');
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 24 * 60 * 60 * 1000);

describe('isReportPublic', () => {
  it.each([
    ['DRAFT', false],
    ['OPEN', 'FULL'],
    ['CLOSED', 'CLOSED_NOTICE'],
    ['ARCHIVED', false],
    ['WITHDRAWN', false],
  ] as const)('should answer %s reports with %s', (status, expected) => {
    expect(isReportPublic({ status, closedAt: daysAgo(1), anonymizedAt: null }, NOW)).toBe(
      expected,
    );
  });

  it.each([
    [89, 'CLOSED_NOTICE'],
    [90, 'CLOSED_NOTICE'],
    [91, false],
  ])('should keep the notice of a report closed %i days ago: %s', (days, expected) => {
    const report = { status: 'CLOSED' as const, closedAt: daysAgo(days), anonymizedAt: null };
    expect(isReportPublic(report, NOW)).toBe(expected);
  });

  it('should not show a closed report without a closing date', () => {
    expect(isReportPublic({ status: 'CLOSED', closedAt: null, anonymizedAt: null }, NOW)).toBe(
      false,
    );
  });

  it.each(REPORT_STATUSES)('should never show an anonymised %s report', (status) => {
    expect(isReportPublic({ status, closedAt: daysAgo(1), anonymizedAt: daysAgo(1) }, NOW)).toBe(
      false,
    );
  });
});

const VERIFIED: ShelterVisibilityInput = { status: 'ACTIVE', verification: 'APPROVED' };
const HIDDEN_SHELTERS: ShelterVisibilityInput[] = [
  { status: 'FROZEN', verification: 'APPROVED' },
  { status: 'ACTIVE', verification: 'REVOKED' },
  { status: 'ACTIVE', verification: 'REQUESTED' },
  { status: 'ACTIVE', verification: 'REJECTED' },
  { status: 'ACTIVE', verification: null },
];

describe('isShelterPublic', () => {
  it('should show an active and verified shelter', () => {
    expect(isShelterPublic(VERIFIED)).toBe(true);
  });

  it.each(HIDDEN_SHELTERS)('should hide a $status shelter with $verification', (shelter) => {
    expect(isShelterPublic(shelter)).toBe(false);
  });
});

describe('isSightingPublic', () => {
  const expected = {
    ACTIVE: 'LISTED',
    CONFIRMED: 'LISTED',
    CLOSED: 'BY_LINK',
    ARCHIVED: 'BY_LINK',
    WITHDRAWN: false,
  } as const;

  it.each(SIGHTING_STATUSES)('should answer %s sightings', (status) => {
    expect(isSightingPublic({ status })).toBe(expected[status]);
    expect(isSightingPublic({ status }, VERIFIED)).toBe(expected[status]);
  });

  it.each(SIGHTING_STATUSES)('should hide %s sightings of a hidden shelter', (status) => {
    for (const shelter of HIDDEN_SHELTERS) {
      expect(isSightingPublic({ status }, shelter)).toBe(false);
    }
  });
});

describe('content that was taken down or ended long ago', () => {
  const now = new Date('2028-06-01T12:00:00Z');
  const recently = new Date('2028-01-01T12:00:00Z');
  const longAgo = new Date('2027-01-01T12:00:00Z');

  it('should stop opening a sighting a year after it ended', () => {
    for (const ended of [{ archivedAt: longAgo }, { closedAt: longAgo }]) {
      expect(isSightingPublic({ status: 'ARCHIVED', ...ended }, undefined, now)).toBe(false);
    }
    expect(isSightingPublic({ status: 'CLOSED', closedAt: recently }, undefined, now)).toBe(
      'BY_LINK',
    );
    expect(isSightingPublic({ status: 'ACTIVE', archivedAt: longAgo }, undefined, now)).toBe(
      'LISTED',
    );
  });

  it('should hide what was taken down, whatever its state', () => {
    expect(isSightingPublic({ status: 'CLOSED', withdrawnAt: recently }, undefined, now)).toBe(
      false,
    );
    const report = { status: 'CLOSED' as const, closedAt: now, anonymizedAt: null };
    expect(isReportPublic({ ...report, withdrawnAt: recently }, now)).toBe(false);
    expect(isReportPublic(report, now)).toBe('CLOSED_NOTICE');
  });
});
