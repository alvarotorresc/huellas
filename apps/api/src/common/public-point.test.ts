import { distanceMeters } from '@huellas/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { publicPoint } from './public-point.js';

const home = { lat: 37.38412, lng: -6.00391 };

afterEach(() => vi.unstubAllEnvs());

describe('publicPoint', () => {
  it('should always publish the same zone for the same point, never the point', () => {
    vi.stubEnv('FUZZ_SECRET', 'a'.repeat(32));
    const zone = publicPoint(home);

    expect(publicPoint(home)).toEqual(zone);
    expect(distanceMeters(home, zone)).toBeGreaterThan(20);
    expect(distanceMeters(home, zone)).toBeLessThan(500);
  });

  it('should depend on the secret', () => {
    vi.stubEnv('FUZZ_SECRET', 'a'.repeat(32));
    const first = publicPoint(home);
    vi.stubEnv('FUZZ_SECRET', 'b'.repeat(32));

    expect(publicPoint(home)).not.toEqual(first);
  });

  it('should work without a secret outside production', () => {
    vi.stubEnv('FUZZ_SECRET', '');

    expect(publicPoint(home)).toEqual(publicPoint(home));
  });
});
