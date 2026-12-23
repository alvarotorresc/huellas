// Publishes a zone instead of the real place. The zone depends only on the cell
// of a fixed grid that holds the point, plus a secret. Publishing from the same
// place again therefore shows the same zone, and averaging many publications
// reveals nothing: no publication says more than which cell it came from.
import { METERS_PER_DEGREE, radians } from './distance.js';
import type { LatLng } from './distance.js';

const CELL_METERS = 250;

// A point is never more than 177 m from the centre of its cell. Keeping the
// published point at least 200 m from that centre means it can never be the real
// one, and at most 300 m means it is always within 500 m of it.
const MIN_OFFSET_METERS = 200;
const MAX_OFFSET_METERS = 300;

const UINT32_RANGE = 2 ** 32;

/**
 * @param digest A keyed hash of at least eight bytes, such as HMAC-SHA-256 with a
 * secret. The secret must not change, or every published zone would move.
 */
export function fuzzPoint(exact: LatLng, digest: (message: string) => Uint8Array): LatLng {
  const row = Math.floor((exact.lat * METERS_PER_DEGREE) / CELL_METERS);
  const centreLat = ((row + 0.5) * CELL_METERS) / METERS_PER_DEGREE;
  // Degrees of longitude shrink towards the poles, so each row has its own width.
  const metersPerDegreeLng = METERS_PER_DEGREE * Math.cos(radians(centreLat));
  const column = Math.floor((exact.lng * metersPerDegreeLng) / CELL_METERS);
  const centreLng = ((column + 0.5) * CELL_METERS) / metersPerDegreeLng;

  const bytes = digest(`${column}:${row}`);
  const random = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const angle = (random.getUint32(0) / UINT32_RANGE) * 2 * Math.PI;
  // The square root spreads the points evenly over the area of the ring.
  const offset = Math.sqrt(
    MIN_OFFSET_METERS ** 2 +
      (random.getUint32(4) / UINT32_RANGE) * (MAX_OFFSET_METERS ** 2 - MIN_OFFSET_METERS ** 2),
  );

  return {
    lat: centreLat + (offset * Math.cos(angle)) / METERS_PER_DEGREE,
    lng: centreLng + (offset * Math.sin(angle)) / metersPerDegreeLng,
  };
}
