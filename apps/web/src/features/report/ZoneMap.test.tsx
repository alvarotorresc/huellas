import { act, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderWithTexts } from '../../testing/render';
import { ZoneMap } from './ZoneMap';

vi.mock('../../ui/map/MapView', () => import('../../testing/fake-map'));

const zone = { lat: 37.38, lng: -6, radiusMeters: 500 as const };

describe('the zone of a report', () => {
  it('should fetch the map only once the reader gets near', () => {
    let arrive = () => {};
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(report: (entries: { isIntersecting: boolean }[]) => void) {
          arrive = () => report([{ isIntersecting: true }]);
        }
        observe() {}
        disconnect() {}
      },
    );
    renderWithTexts(<ZoneMap zone={zone} label="Zona" />);
    expect(screen.queryByRole('group', { name: 'Zona' })).toBeNull();

    act(() => arrive());

    expect(screen.getByRole('group', { name: 'Zona' })).toBeTruthy();
  });

  it('should show it at once where nothing can say what is near', () => {
    renderWithTexts(<ZoneMap zone={zone} label="Zona" />);

    expect(screen.getByRole('group', { name: 'Zona' })).toBeTruthy();
  });
});
