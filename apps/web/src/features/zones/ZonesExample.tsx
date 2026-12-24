'use client';

// A zone in the middle of Madrid, whose size can be tried, and the notice it sends.
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Photo } from '../../ui/Photo';
import { RadiusSlider } from '../../ui/RadiusSlider';
import { EXAMPLE_PHOTOS } from '../account/examples';
import { PlaceMap } from '../places/PlaceMap';
import styles from './Zones.module.css';

const CENTER = { lat: 40.4087, lng: -3.701 };

export function ZonesExample() {
  const t = useTranslations('zones.example');
  const [radius, setRadius] = useState(1000);

  return (
    <div className={styles.example}>
      <PlaceMap
        label={t('map')}
        center={CENTER}
        zoom={13}
        area={{ center: CENTER, radiusMeters: radius }}
        still
      />
      <RadiusSlider value={radius} onChange={setRadius} />
      <div className={styles.notice}>
        <Photo {...EXAMPLE_PHOTOS.misi} alt="" className={styles.noticePhoto} />
        <p>
          <strong>{t('title')}</strong>
          <span>{t('what')}</span>
          <small>{t('note')}</small>
        </p>
      </div>
    </div>
  );
}
