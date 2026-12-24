'use client';

import type { PublicZone } from '@huellas/shared';
import { PlaceMap } from '../places/PlaceMap';

/** The zone of a report as a picture: the page scrolls over it. */
export function ZoneMap({ zone, label }: { zone: PublicZone; label: string }) {
  return (
    <PlaceMap
      label={label}
      center={zone}
      zoom={13}
      area={{ center: zone, radiusMeters: zone.radiusMeters }}
      still
    />
  );
}
