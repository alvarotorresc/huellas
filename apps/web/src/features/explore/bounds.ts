// From what the map shows to what the API is asked.
import { EXPLORE_RADIUS_KM, MAP_MAX_SPAN, distanceMeters } from '@huellas/shared';
import type { LatLng } from '@huellas/shared';
import type { MapViewport } from '../../ui/map/MapView';

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** The box of the view, no larger than the map route answers. */
export function boxOf({ center, west, south, east, north }: MapViewport) {
  const width = Math.min(east - west, MAP_MAX_SPAN.lng);
  const height = Math.min(north - south, MAP_MAX_SPAN.lat);
  const cut = width < east - west || height < north - south;
  const box = cut
    ? {
        west: center.lng - width / 2,
        east: center.lng + width / 2,
        south: center.lat - height / 2,
        north: center.lat + height / 2,
      }
    : { west, south, east, north };

  return {
    west: clamp(box.west, -180, 180),
    south: clamp(box.south, -90, 90),
    east: clamp(box.east, -180, 180),
    north: clamp(box.north, -90, 90),
  };
}

/** The circle that holds the view, rounded so that a tremor does not ask again. */
export function radiusOf({ center, east, north }: MapViewport): number {
  const corner = distanceMeters(center, { lat: north, lng: east }) / 1000;
  const rounded = corner < 10 ? Math.ceil(corner * 2) / 2 : Math.ceil(corner);
  return clamp(rounded, EXPLORE_RADIUS_KM.min, EXPLORE_RADIUS_KM.max);
}

/** A view around a point before the map has said what it shows. */
export function viewportAround(center: LatLng, km: number, zoom: number): MapViewport {
  const lat = km / 111.32;
  const lng = lat / Math.cos((center.lat * Math.PI) / 180);
  return {
    center,
    zoom,
    west: center.lng - lng,
    south: center.lat - lat,
    east: center.lng + lng,
    north: center.lat + lat,
  };
}

/** The peninsula and the islands close to it, before the map is there. */
export const SPAIN_VIEW: MapViewport = {
  center: { lat: 40.1, lng: -3.6 },
  zoom: 5,
  west: -10,
  south: 35,
  east: 4.6,
  north: 44,
};

/** A zoom that shows a circle of this radius on a phone. */
export const zoomFor = (km: number): number => (km <= 1 ? 13.5 : km <= 5 ? 11.6 : 9.4);
