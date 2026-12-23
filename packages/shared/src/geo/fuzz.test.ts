import { describe, expect, it } from 'vitest';
import { METERS_PER_DEGREE, distanceMeters, radians } from './distance.js';
import type { LatLng } from './distance.js';
import { fuzzPoint } from './fuzz.js';

/** Stands in for the keyed hash of the server. Not for real secrets. */
function testDigest(secret: string) {
  return (message: string) => {
    const bytes = new Uint8Array(32);
    const view = new DataView(bytes.buffer);
    for (let word = 0; word < 8; word += 1) {
      let hash = 2_166_136_261 ^ word;
      for (const character of `${secret}|${message}`) {
        hash = Math.imul(hash ^ character.charCodeAt(0), 16_777_619);
      }
      hash = Math.imul(hash ^ (hash >>> 16), 0x85ebca6b);
      hash = Math.imul(hash ^ (hash >>> 13), 0xc2b2ae35);
      view.setUint32(word * 4, (hash ^ (hash >>> 16)) >>> 0);
    }
    return bytes;
  };
}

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

const digest = testDigest('a test secret');
const fuzz = (point: LatLng) => fuzzPoint(point, digest);
const key = ({ lat, lng }: LatLng) => `${lat},${lng}`;

const move = (from: LatLng, northMeters: number, eastMeters: number): LatLng => ({
  lat: from.lat + northMeters / METERS_PER_DEGREE,
  lng: from.lng + eastMeters / (METERS_PER_DEGREE * Math.cos(radians(from.lat))),
});

const random = generator(7);
// From the Canary Islands to the Pyrenees.
const POINTS = Array.from({ length: 10_000 }, () => ({
  lat: 27.6 + random() * 16.2,
  lng: -18.2 + random() * 22.6,
}));

/** The corners and the middle of the cell that holds a point. */
function cellOf(point: LatLng) {
  const row = Math.floor((point.lat * METERS_PER_DEGREE) / 250);
  const lat = ((row + 0.5) * 250) / METERS_PER_DEGREE;
  const width = METERS_PER_DEGREE * Math.cos(radians(lat));
  const column = Math.floor((point.lng * width) / 250);
  const at = (x: number, y: number) => ({
    lat: ((row + y) * 250) / METERS_PER_DEGREE,
    lng: ((column + x) * 250) / width,
  });

  return {
    centre: at(0.5, 0.5),
    corners: [at(0.001, 0.001), at(0.999, 0.001), at(0.001, 0.999), at(0.999, 0.999)],
  };
}

const HOME = { lat: 37.3851, lng: -6.0022 };

describe('fuzzPoint', () => {
  it('should always publish a point within 500 m, and never the real one', () => {
    for (const point of POINTS) {
      const distance = distanceMeters(point, fuzz(point));

      expect(distance).toBeGreaterThan(20);
      expect(distance).toBeLessThan(480);
    }
  });

  it.each([0, 0x00, 0x20, 0x40, 0x60, 0x80, 0xa0, 0xc0, 0xe0, 0xff])(
    'should keep the bounds from every corner of a cell, whatever the hash (%i)',
    (angleByte) => {
      for (const radiusByte of [0x00, 0xff]) {
        const extreme = () =>
          Uint8Array.from({ length: 32 }, (_, index) => (index < 4 ? angleByte : radiusByte));

        for (const point of [HOME, { lat: 43.3, lng: 3.1 }, { lat: 27.7, lng: -17.9 }]) {
          for (const corner of cellOf(point).corners) {
            const distance = distanceMeters(corner, fuzzPoint(corner, extreme));

            expect(distance).toBeGreaterThan(20);
            expect(distance).toBeLessThan(480);
          }
        }
      }
    },
  );

  it('should give the same zone for the same point', () => {
    expect(fuzz(HOME)).toEqual(fuzz({ ...HOME }));
  });

  it('should give one zone to every point of a cell', () => {
    for (const point of POINTS.slice(0, 500)) {
      const { centre, corners } = cellOf(point);
      const zones = [point, centre, ...corners].map((inside) => key(fuzz(inside)));

      expect(new Set(zones).size).toBe(1);
    }
  });

  it('should not move the zone however many times the same site publishes', () => {
    const { corners, centre } = cellOf(HOME);
    const inside = () => {
      const [southWest = centre, , , northEast = centre] = corners;
      return {
        lat: southWest.lat + random() * (northEast.lat - southWest.lat),
        lng: southWest.lng + random() * (northEast.lng - southWest.lng),
      };
    };
    const zones = new Set(Array.from({ length: 5_000 }, () => key(fuzz(inside()))));

    expect([...zones]).toEqual([key(fuzz(centre))]);
  });

  it('should show only a handful of zones to a jittery device, however long it publishes', () => {
    // A home on a corner of the grid is the worst case: four cells meet there.
    const corner = cellOf(HOME).corners[0] ?? HOME;
    const jitter = () => move(corner, (random() - 0.5) * 30, (random() - 0.5) * 30);
    const zonesAfter = (times: number) =>
      new Set(Array.from({ length: times }, () => key(fuzz(jitter())))).size;

    expect(zonesAfter(200)).toBeLessThanOrEqual(4);
    expect(zonesAfter(20_000)).toBeLessThanOrEqual(4);
  });

  it('should depend on the secret', () => {
    const other = testDigest('another test secret');
    const moved = POINTS.slice(0, 100).filter(
      (point) => key(fuzzPoint(point, other)) !== key(fuzz(point)),
    );

    expect(moved).toHaveLength(100);
  });

  it('should spread the published points all around the real ones', () => {
    const quadrants = new Set(
      POINTS.slice(0, 500).map((point) => {
        const zone = fuzz(point);
        return `${zone.lat > point.lat} ${zone.lng > point.lng}`;
      }),
    );

    expect(quadrants.size).toBe(4);
  });

  it('should ask for the hash of the cell and nothing more precise', () => {
    const messages: string[] = [];
    fuzzPoint(HOME, (message) => {
      messages.push(message);
      return digest(message);
    });

    expect(messages).toEqual([expect.stringMatching(/^-?\d+:-?\d+$/)]);
  });
});
