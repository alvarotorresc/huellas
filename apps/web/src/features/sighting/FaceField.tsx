'use client';

// "Touch their face", with what it is for. The field that asked for the photo is gone,
// so whoever uses a keyboard is brought here.
import { useTranslations } from 'next-intl';
import { useEffect, useRef } from 'react';
import type { ComponentProps } from 'react';
import { FacePointPicker } from '../../ui/FacePointPicker';
import styles from './Sighting.module.css';

export function FaceField(props: ComponentProps<typeof FacePointPicker>) {
  const t = useTranslations('flow');
  const labelRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    // Only when nothing else has it: on a new step it goes to the question.
    if (document.activeElement === document.body) labelRef.current?.focus({ preventScroll: true });
  }, []);

  return (
    <div className={styles.face}>
      <div>
        <h3 ref={labelRef} tabIndex={-1}>
          {t('face')}
        </h3>
        <p className={styles.hint}>{t('faceLead')}</p>
      </div>
      <FacePointPicker {...props} />
    </div>
  );
}
