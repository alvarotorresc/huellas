'use client';

import type { ComponentProps } from 'react';
import { MapView } from '../../ui/map/MapView';
import { useHydrated } from '../shell/useHydrated';
import { useNear } from './useNear';
import styles from './PlaceMap.module.css';

/**
 * A map inside a page. It is the heaviest thing of it and rarely the first, so it
 * is fetched when the reader gets near.
 */
export function PlaceMap({
  className,
  ...map
}: Omit<ComponentProps<typeof MapView>, 'hold' | 'onView'>) {
  const ready = useHydrated();
  const [watch, near] = useNear<HTMLDivElement>();

  // Without scripts there is no map: the words around it say where.
  if (!ready) return null;

  return (
    <div ref={watch} className={[styles.map, className].filter(Boolean).join(' ')}>
      {near && <MapView {...map} />}
    </div>
  );
}
