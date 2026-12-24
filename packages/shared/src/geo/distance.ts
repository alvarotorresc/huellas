export interface LatLng {
  lat: number;
  lng: number;
}

/** Mean radius of the Earth. */
export const EARTH_RADIUS_METERS = 6_371_008.8;

export const METERS_PER_DEGREE = (EARTH_RADIUS_METERS * Math.PI) / 180;

export const radians = (degrees: number) => (degrees * Math.PI) / 180;

/** Great circle distance between two points. */
export function distanceMeters(a: LatLng, b: LatLng): number {
  const halfLat = radians(b.lat - a.lat) / 2;
  const halfLng = radians(b.lng - a.lng) / 2;
  const chord =
    Math.sin(halfLat) ** 2 +
    Math.cos(radians(a.lat)) * Math.cos(radians(b.lat)) * Math.sin(halfLng) ** 2;

  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.min(1, Math.sqrt(chord)));
}
