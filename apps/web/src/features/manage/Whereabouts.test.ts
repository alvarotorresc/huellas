import { describe, expect, it } from 'vitest';
import { ownSighting } from '../../testing/fixtures';
import { movedTo } from './Whereabouts';

const sighting = {
  ...ownSighting,
  exactLocation: { lat: 37.38, lng: -6 },
  locationSource: 'ADDRESS' as const,
};

describe('correcting where and when', () => {
  it('should send nothing when nothing moved', () => {
    const same = { location: { lat: 37.38, lng: -6, source: 'ADDRESS' as const } };

    expect(movedTo(sighting, { ...same, occurredAt: sighting.occurredAt })).toEqual({});
  });

  it('should send the new place with its district, and the new hour', () => {
    const changes = movedTo(sighting, {
      location: { lat: 37.39, lng: -6.01, source: 'ADDRESS', areaLabel: 'Triana', label: 'Betis' },
      occurredAt: '2026-12-20T10:00:00.000Z',
    });

    expect(changes).toEqual({
      location: { lat: 37.39, lng: -6.01, source: 'ADDRESS' },
      areaLabel: 'Triana',
      occurredAt: '2026-12-20T10:00:00.000Z',
    });
  });
});
