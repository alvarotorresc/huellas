'use client';

import type { PublicZone } from '@huellas/shared';
import { MapView } from '../../ui/map/MapView';
import { useHydrated } from '../shell/useHydrated';
import styles from './Report.module.css';

/** The zone of a report as a picture: the page scrolls over it. */
export function ZoneMap({ zone, label }: { zone: PublicZone; label: string }) {
  const ready = useHydrated();
  // Without scripts there is no map: the words under it say where.
  if (!ready) return null;

  return (
    <div className={styles.map}>
      <MapView
        label={label}
        center={zone}
        zoom={13}
        area={{ center: zone, radiusMeters: zone.radiusMeters }}
        still
      />
    </div>
  );
}
