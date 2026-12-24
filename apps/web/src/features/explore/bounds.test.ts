import { distanceMeters } from '@huellas/shared';
import { describe, expect, it } from 'vitest';
import { SPAIN_BOUNDS } from '../../ui/map/geometry';
import { radiusOf, SPAIN_VIEW, viewportAround, viewportOn } from './bounds';

const triana = { lat: 37.38, lng: -6 };

describe('viewportOn', () => {
  it('should hold what a box of that size shows at that zoom', () => {
    const view = viewportOn(triana, 13, { width: 390, height: 424 });
    const across = distanceMeters(
      { lat: triana.lat, lng: view.west },
      { lat: triana.lat, lng: view.east },
    );
    const up = distanceMeters(
      { lat: view.south, lng: triana.lng },
      { lat: view.north, lng: triana.lng },
    );

    // 7.59 m to the pixel at this latitude and zoom.
    expect(across / 390).toBeCloseTo(7.59, 1);
    expect(up / 424).toBeCloseTo(7.59, 1);
    expect(radiusOf(view)).toBe(2.5);
  });

  it('should take the same distance both ways when given one', () => {
    expect(viewportAround(triana, 3, 13)).toEqual(viewportAround(triana, { across: 3, up: 3 }, 13));
  });
});

describe('SPAIN_VIEW', () => {
  it('should be centred where the map is once it frames the country', () => {
    const [[west, south], [east, north]] = SPAIN_BOUNDS;
    // The projection of the map: halfway up it is not halfway between latitudes.
    const y = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
    const middle = ((Math.atan(Math.exp((y(south) + y(north)) / 2)) - Math.PI / 4) * 360) / Math.PI;

    expect(SPAIN_VIEW.center.lat).toBeCloseTo(middle, 4);
    expect(SPAIN_VIEW.center.lng).toBeCloseTo((west + east) / 2, 4);
    expect(radiusOf(SPAIN_VIEW)).toBe(500);
  });
});
