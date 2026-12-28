import type { LatLng } from '@levy/shared';

/** Every published place is a zone of this radius. It is not a setting. */
export const ZONE_RADIUS_METERS = 500;

type Bounds = [[number, number], [number, number]];

/*
 * Framed together, the Canary Islands would shrink the rest to a stamp. So the
 * view of Spain frames the peninsula, the Balearics, Ceuta and Melilla, and the
 * islands get their own box, as on any map printed here.
 */
export const SPAIN_BOUNDS: Bounds = [
  [-9.4, 35.2],
  [4.4, 43.9],
];

export const CANARY_BOUNDS: Bounds = [
  [-18.2, 27.6],
  [-13.3, 29.5],
];

export function isInCanaries({ lat, lng }: LatLng): boolean {
  const [[west, south], [east, north]] = CANARY_BOUNDS;
  return lat >= south && lat <= north && lng >= west && lng <= east;
}

const EARTH_CIRCUMFERENCE_METERS = 40_075_016.686;
const METERS_PER_DEGREE = 111_320;
const radians = (degrees: number) => (degrees * Math.PI) / 180;

/** For the 512 px tiles MapLibre zooms are counted in. */
export function metersPerPixel(lat: number, zoom: number): number {
  return (EARTH_CIRCUMFERENCE_METERS * Math.cos(radians(lat))) / (512 * 2 ** zoom);
}

/** The point `meters` north of another: the top of its zone. */
export function northOf({ lat, lng }: LatLng, meters: number): LatLng {
  return { lat: lat + meters / METERS_PER_DEGREE, lng };
}

/** The outline of a zone, as `[lng, lat]` pairs closing on themselves. */
export function circleRing(centre: LatLng, meters: number, points = 96): [number, number][] {
  const lngPerMeter = 1 / (METERS_PER_DEGREE * Math.cos(radians(centre.lat)));
  return Array.from({ length: points + 1 }, (_, i) => {
    const angle = (i / points) * 2 * Math.PI;
    return [
      centre.lng + meters * Math.cos(angle) * lngPerMeter,
      centre.lat + (meters * Math.sin(angle)) / METERS_PER_DEGREE,
    ];
  });
}

/** What a map has to frame to show the whole zone of every one of these points. */
export function boundsOfZones(points: LatLng[]): Bounds {
  // Room above for the photo that hangs from the top of each zone.
  const boxes = points.map((point) => boundsAround(point, ZONE_RADIUS_METERS * 1.5));
  return [
    [Math.min(...boxes.map(([[west]]) => west)), Math.min(...boxes.map(([[, south]]) => south))],
    [
      Math.max(...boxes.map(([, [east]]) => east)),
      Math.max(...boxes.map(([, [, north]]) => north)),
    ],
  ];
}

export function boundsAround(centre: LatLng, meters: number): [[number, number], [number, number]] {
  const lat = meters / METERS_PER_DEGREE;
  const lng = lat / Math.cos(radians(centre.lat));
  return [
    [centre.lng - lng, centre.lat - lat],
    [centre.lng + lng, centre.lat + lat],
  ];
}
