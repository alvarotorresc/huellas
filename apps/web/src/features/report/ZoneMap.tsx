'use client';

import type { PublicZone } from '@huellas/shared';
import { useCallback, useState } from 'react';
import { MapView } from '../../ui/map/MapView';
import { useHydrated } from '../shell/useHydrated';
import styles from './Report.module.css';

/**
 * The zone of a report as a picture: the page scrolls over it. The map is below
 * the fold of a phone and is the heaviest thing of the page, so it is fetched
 * when the reader gets near.
 */
export function ZoneMap({ zone, label }: { zone: PublicZone; label: string }) {
  const ready = useHydrated();
  const [near, setNear] = useState(false);

  const watch = useCallback((element: HTMLDivElement) => {
    if (typeof IntersectionObserver === 'undefined') {
      setNear(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setNear(true);
          observer.disconnect();
        }
      },
      { rootMargin: '100px' },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // Without scripts there is no map: the words under it say where.
  if (!ready) return null;

  return (
    <div ref={watch} className={styles.map}>
      {near && (
        <MapView
          label={label}
          center={zone}
          zoom={13}
          area={{ center: zone, radiusMeters: zone.radiusMeters }}
          still
        />
      )}
    </div>
  );
}
