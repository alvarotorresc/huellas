// Publishes a zone instead of the real place: the centre of the cell of a fixed
// hexagonal grid that holds the point. There is no offset and no secret. A published
// point tells which cell the place is in and nothing more, however many times it is
// asked for and however well its making is known.
//
// The migration that moved the points already stored repeats these figures in SQL.
import { EARTH_RADIUS_METERS, radians } from './distance.js';
import type { LatLng } from './distance.js';

/**
 * From the middle of a cell to its corners. The projection stretches it between
 * 492 and 498 m on the ground anywhere in Spain, so that a place is always within
 * the 500 m of the zone that is drawn around the published point.
 */
const CELL_RADIUS = 495;

// Lambert's conformal conic with its two standard parallels around Spain, the Canary
// Islands included: shapes are kept and lengths are true to within 0.6 % there.
const SOUTH_PARALLEL = radians(30.5);
const NORTH_PARALLEL = radians(41.5);
const CENTRAL_MERIDIAN = -3.5;
/** The south pole itself is at infinity on this projection. */
const MAX_LATITUDE = 89.999;

const slope = (latitude: number) => Math.tan(Math.PI / 4 + latitude / 2);
const CONE =
  Math.log(Math.cos(SOUTH_PARALLEL) / Math.cos(NORTH_PARALLEL)) /
  Math.log(slope(NORTH_PARALLEL) / slope(SOUTH_PARALLEL));
const SCALE =
  (EARTH_RADIUS_METERS * Math.cos(SOUTH_PARALLEL) * slope(SOUTH_PARALLEL) ** CONE) / CONE;

/** Brings a longitude back between -180 and 180. */
const wrap = (degrees: number) => degrees - 360 * Math.floor((degrees + 180) / 360);

function project({ lat, lng }: LatLng): { x: number; y: number } {
  const latitude = radians(Math.max(-MAX_LATITUDE, Math.min(MAX_LATITUDE, lat)));
  const radius = SCALE / slope(latitude) ** CONE;
  const angle = CONE * radians(wrap(lng - CENTRAL_MERIDIAN));
  return { x: radius * Math.sin(angle), y: -radius * Math.cos(angle) };
}

function unproject(x: number, y: number): LatLng {
  const latitude = 2 * Math.atan((SCALE / Math.hypot(x, y)) ** (1 / CONE)) - Math.PI / 2;
  const angle = Math.atan2(x, -y);
  return {
    lat: latitude / radians(1),
    lng: wrap(CENTRAL_MERIDIAN + angle / CONE / radians(1)),
  };
}

/** The hexagon that holds a point of the plane, in axial coordinates. */
function cellOf(x: number, y: number): { column: number; row: number } {
  const q = ((Math.sqrt(3) / 3) * x - y / 3) / CELL_RADIUS;
  const r = ((2 / 3) * y) / CELL_RADIUS;
  // Round the three cube coordinates, and rebuild the one that moved the most.
  let column = Math.round(q);
  let row = Math.round(r);
  const third = Math.round(-q - r);
  const off = [Math.abs(column - q), Math.abs(row - r), Math.abs(third + q + r)] as const;

  if (off[0] > off[1] && off[0] > off[2]) column = -row - third;
  else if (off[1] > off[2]) row = -column - third;
  return { column, row };
}

/** The point to publish for a place: the same for every place of its cell. */
export function publicPoint(exact: LatLng): LatLng {
  const { x, y } = project(exact);
  const { column, row } = cellOf(x, y);
  return unproject(CELL_RADIUS * Math.sqrt(3) * (column + row / 2), CELL_RADIUS * 1.5 * row);
}
