'use client';

// The photos of a report: one large, and the rest to put in its place.
import type { PhotoDto } from '@huellas/shared';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Photo } from '../../ui/Photo';
import { photoSource } from '../animal/photo';
import { useHydrated } from '../shell/useHydrated';
import styles from './Report.module.css';

export function Gallery({ photos, name }: { photos: readonly PhotoDto[]; name: string }) {
  const t = useTranslations('report');
  const ready = useHydrated();
  const [chosen, setChosen] = useState(0);
  const main = photos[chosen] ?? photos[0];
  if (!main) return null;

  return (
    <div className={styles.pictures}>
      <Photo
        {...photoSource(main, 'full')}
        alt={t('photoAlt', { name })}
        className={styles.hero}
        priority
      />
      {photos.length > 1 && (
        <ul className={styles.others} aria-label={t('photos', { name })}>
          {photos.map((photo, index) => {
            const alt = t('showPhoto', { index: index + 1, total: photos.length });
            const small = <Photo {...photoSource(photo, 'thumb')} alt={alt} />;
            return (
              <li key={photo.id}>
                {/* Without scripts there would be nothing to press. */}
                {ready ? (
                  <button
                    type="button"
                    aria-pressed={index === chosen}
                    onClick={() => setChosen(index)}
                  >
                    {small}
                  </button>
                ) : (
                  small
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
