'use client';

// What a published place looks like: a zone, on a real map, with nothing in its middle.
import { useTranslations } from 'next-intl';
import { MapView } from '../../ui/map/MapView';
import styles from './Home.module.css';
import { useNear } from './useNear';

const TRIANA = { center: { lat: 37.3829, lng: -6.0014 }, radiusMeters: 500 };

export function ZoneExample() {
  const t = useTranslations('home');
  const { ref, near } = useNear<HTMLElement>();

  return (
    <figure ref={ref}>
      <div className={styles.zone}>
        <MapView
          still
          hold={!near}
          label={t('zoneLabel')}
          center={TRIANA.center}
          zoom={13}
          area={TRIANA}
        />
      </div>
      <figcaption>{t('zoneCaption')}</figcaption>
    </figure>
  );
}
