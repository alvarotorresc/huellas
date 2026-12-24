'use client';

// The camera or the gallery, whichever the phone offers. The photo is made small
// here, before it goes anywhere.
import { Camera } from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import type { ChangeEvent } from 'react';
import { reducePhoto, toDataUrl } from '../../photos/reduce';
import { Spinner } from '../../ui/Spinner';
import styles from './Sighting.module.css';

interface Props {
  onPhoto: (dataUrl: string, blob: Blob) => void;
  title?: string;
  /** While it is true, what is sent would go without the photo. */
  onPreparing?: (preparing: boolean) => void;
}

export function PhotoInput({ onPhoto, title, onPreparing }: Props) {
  const t = useTranslations('sighting');
  const [preparing, setPreparing] = useState(false);
  const [failed, setFailed] = useState(false);

  const read = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.target;
    const file = input.files?.[0];
    // The same file can be chosen again after removing it.
    input.value = '';
    if (!file) return;
    setPreparing(true);
    onPreparing?.(true);
    setFailed(false);
    try {
      const blob = await reducePhoto(file);
      onPhoto(await toDataUrl(blob), blob);
    } catch {
      setFailed(true);
    } finally {
      setPreparing(false);
      onPreparing?.(false);
    }
  };

  return (
    <div>
      <label className={styles.take}>
        <input
          type="file"
          accept="image/*"
          className="visually-hidden"
          onChange={(event) => void read(event)}
        />
        <Camera weight="bold" aria-hidden="true" />
        <span>
          <span className={styles.takeTitle}>{title ?? t('takePhoto')}</span>
          <span className={styles.takeDetail}>{t('takeDetail')}</span>
        </span>
      </label>
      <p role="status" className={styles.preparing}>
        {preparing && (
          <>
            <Spinner />
            {t('preparing')}
          </>
        )}
      </p>
      <p role="alert" className={styles.error}>
        {failed && t('photoFailed')}
      </p>
    </div>
  );
}
