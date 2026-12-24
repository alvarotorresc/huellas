'use client';

import { Eye, EyeSlash } from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from './Button';
import { Photo } from './Photo';
import type { PhotoSource } from './Photo';
import styles from './SensitivePhoto.module.css';

/** A photo somebody marked as hard to see: blurred until the reader asks. */
export function SensitivePhoto({ alt, ...photo }: PhotoSource & { alt: string }) {
  const t = useTranslations('photo');
  const [shown, setShown] = useState(false);
  const Icon = shown ? EyeSlash : Eye;

  return (
    <div className={styles.sensitive}>
      <div className={styles.frame}>
        <div className={shown ? styles.clear : styles.blurred} aria-hidden={!shown || undefined}>
          <Photo {...photo} sensitive={false} alt={shown ? alt : ''} className={styles.photo} />
        </div>
        {!shown && (
          <div className={styles.veil}>
            <EyeSlash weight="bold" aria-hidden="true" />
            <p className={styles.title}>{t('sensitiveTitle')}</p>
            <p>{t('sensitiveBody')}</p>
          </div>
        )}
      </div>
      <Button
        variant="secondary"
        icon={<Icon weight="bold" aria-hidden="true" />}
        aria-pressed={shown}
        onClick={() => setShown(!shown)}
      >
        {t(shown ? 'hide' : 'show')}
      </Button>
    </div>
  );
}
