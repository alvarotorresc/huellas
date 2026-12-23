import { describe, expect, it } from 'vitest';
import { METERS_PER_DEGREE, distanceMeters, radians } from './distance.js';
import type { LatLng } from './distance.js';
import { publicPoint } from './zone.js';

/** Small deterministic generator, so that a failure can be repeated. */
function generator(seed: number) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296;
  };
}

const random = generator(7);
const between = (from: number, to: number) => from + random() * (to - from);
const key = ({ lat, lng }: LatLng) => `${lat},${lng}`;

const move = (from: LatLng, northMeters: number, eastMeters: number): LatLng => ({
  lat: from.lat + northMeters / METERS_PER_DEGREE,
  lng: from.lng + eastMeters / (METERS_PER_DEGREE * Math.cos(radians(from.lat))),
});

// From the Canary Islands to the Pyrenees.
const SPAIN = Array.from({ length: 20_000 }, () => ({
  lat: between(27.6, 43.8),
  lng: between(-18.2, 4.4),
}));

const PLACES = {
  'El Hierro': { lat: 27.74, lng: -18.0 },
  'Santa Cruz de Tenerife': { lat: 28.4636, lng: -16.2518 },
  Sevilla: { lat: 37.3851, lng: -6.0022 },
  Madrid: { lat: 40.4168, lng: -3.7038 },
  Ribadeo: { lat: 43.5337, lng: -7.0408 },
  Menorca: { lat: 39.89, lng: 4.26 },
};

/** The places around a zone that would have published it: how many square meters. */
function areaOfCell(zone: LatLng): number {
  const side = 1_200;
  const samples = 40_000;
  let inside = 0;
  for (let i = 0; i < samples; i += 1) {
    const at = move(zone, between(-side / 2, side / 2), between(-side / 2, side / 2));
    if (key(publicPoint(at)) === key(zone)) inside += 1;
  }
  return (inside / samples) * side ** 2;
}

describe('publicPoint', () => {
  it('should always publish a point within 500 m of the place', () => {
    const farthest = Math.max(...SPAIN.map((point) => distanceMeters(point, publicPoint(point))));

    expect(farthest).toBeGreaterThan(480);
    expect(farthest).toBeLessThan(498);
  });

  it('should also do so anywhere in the world, where a draft may be', () => {
    const elsewhere = [
      ...Array.from({ length: 20_000 }, () => ({
        lat: between(-90, 90),
        lng: between(-180, 180),
      })),
      { lat: 90, lng: 0 },
      { lat: -90, lng: 0 },
      { lat: 40, lng: 176.5 },
      { lat: 40, lng: -176.5 },
      { lat: 0, lng: 180 },
    ];

    for (const point of elsewhere) {
      const zone = publicPoint(point);
      expect(distanceMeters(point, zone)).toBeLessThan(500);
      expect(Math.abs(zone.lng)).toBeLessThanOrEqual(180);
    }
  });

  it('should publish the same point for the same place, from itself too', () => {
    for (const point of SPAIN.slice(0, 2_000)) {
      const zone = publicPoint(point);
      expect(publicPoint({ ...point })).toEqual(zone);
      expect(key(publicPoint(zone))).toBe(key(zone));
    }
  });

  it.each(Object.entries(PLACES))(
    'should cover most of the circle it shows around %s',
    (_name, place) => {
      const area = areaOfCell(publicPoint(place));
      const circle = Math.PI * 500 ** 2;

      // A regular hexagon of 495 m of radius is 636 600 m2: 81 % of the circle.
      expect(area / circle).toBeGreaterThan(0.78);
      expect(area / circle).toBeLessThan(0.84);
    },
  );

  it('should tell only the cell, however many places of it are published', () => {
    const zone = publicPoint(PLACES.Sevilla);
    const published = new Set(
      Array.from({ length: 5_000 }, () =>
        publicPoint(move(zone, between(-200, 200), between(-200, 200))),
      ).map(key),
    );

    expect([...published]).toEqual([key(zone)]);
  });

  it('should publish neighbouring cells about 860 m apart', () => {
    const zone = publicPoint(PLACES.Madrid);
    const distances = [0, 60, 120, 180, 240, 300].map((bearing) =>
      distanceMeters(
        zone,
        publicPoint(move(zone, 800 * Math.sin(radians(bearing)), 800 * Math.cos(radians(bearing)))),
      ),
    );

    for (const distance of distances) expect(distance).toBeCloseTo(857, -1);
  });
});
