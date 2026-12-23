import { describe, expect, it } from 'vitest';
import { METERS_PER_DEGREE, distanceMeters } from './distance.js';

const SEVILLE = { lat: 37.3862, lng: -6.0025 };
const MADRID = { lat: 40.4168, lng: -3.7038 };

describe('distanceMeters', () => {
  it('should be zero between a point and itself', () => {
    expect(distanceMeters(SEVILLE, SEVILLE)).toBe(0);
  });

  it('should measure a known distance', () => {
    expect(distanceMeters(SEVILLE, MADRID) / 1000).toBeCloseTo(391, 0);
  });

  it('should not depend on the order of the points', () => {
    expect(distanceMeters(SEVILLE, MADRID)).toBeCloseTo(distanceMeters(MADRID, SEVILLE), 6);
  });

  it('should count one degree of latitude', () => {
    const north = { ...SEVILLE, lat: SEVILLE.lat + 1 };
    expect(distanceMeters(SEVILLE, north)).toBeCloseTo(METERS_PER_DEGREE, 6);
  });

  it('should handle opposite points', () => {
    const distance = distanceMeters({ lat: 0, lng: 0 }, { lat: 0, lng: 180 });
    expect(distance).toBeCloseTo(180 * METERS_PER_DEGREE, 3);
  });
});
