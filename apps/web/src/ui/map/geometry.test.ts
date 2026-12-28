import { distanceMeters } from '@levy/shared';
import { describe, expect, it } from 'vitest';
import {
  boundsAround,
  boundsOfZones,
  circleRing,
  isInCanaries,
  metersPerPixel,
  northOf,
  ZONE_RADIUS_METERS,
} from './geometry';

const triana = { lat: 37.3835, lng: -6.0021 };

describe('map geometry', () => {
  it('should draw every zone with a radius of 500 metres', () => {
    expect(ZONE_RADIUS_METERS).toBe(500);
    const ring = circleRing(triana, ZONE_RADIUS_METERS);

    for (const [lng, lat] of ring) {
      expect(distanceMeters(triana, { lat, lng })).toBeCloseTo(500, -1);
    }
    expect(ring.at(-1)![0]).toBeCloseTo(ring[0]![0], 9);
    expect(ring.at(-1)![1]).toBeCloseTo(ring[0]![1], 9);
  });

  it('should measure a pixel by zoom and latitude', () => {
    expect(metersPerPixel(0, 0)).toBeCloseTo(78_271.5, 0);
    expect(metersPerPixel(60, 1)).toBeCloseTo(78_271.5 / 4, 0);
  });

  it('should find the top of a zone', () => {
    expect(distanceMeters(triana, northOf(triana, 500))).toBeCloseTo(500, -1);
  });

  it('should frame a whole alert area', () => {
    const [[west, south], [east, north]] = boundsAround(triana, 2000);

    expect(distanceMeters(triana, { lat: triana.lat, lng: west })).toBeCloseTo(2000, -2);
    expect(distanceMeters(triana, { lat: north, lng: triana.lng })).toBeCloseTo(2000, -2);
    expect(south).toBeLessThan(triana.lat);
    expect(east).toBeGreaterThan(triana.lng);
  });

  it('should frame the whole zone of every point', () => {
    const north = { lat: 37.42, lng: -5.97 };

    const [[west, south], [east, top]] = boundsOfZones([north, triana]);

    expect(distanceMeters(triana, { lat: south, lng: triana.lng })).toBeGreaterThan(500);
    expect(distanceMeters(triana, { lat: triana.lat, lng: west })).toBeGreaterThan(500);
    expect(distanceMeters(north, { lat: top, lng: north.lng })).toBeGreaterThan(500);
    expect(distanceMeters(north, { lat: north.lat, lng: east })).toBeGreaterThan(500);
  });

  it.each([
    [{ lat: 28.12, lng: -15.44 }, true],
    [{ lat: 35.89, lng: -5.31 }, false],
    [triana, false],
  ])('should know whether %o is in the Canary Islands', (place, expected) => {
    expect(isInCanaries(place)).toBe(expected);
  });
});
