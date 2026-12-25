'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '../../ui/Button';
import { FACE_GUESS } from '../../ui/focal';
import { FaceField } from '../sighting/FaceField';
import { PhotoInput } from '../sighting/PhotoInput';
import { StepForm } from '../sighting/StepForm';
import styles from './Lost.module.css';
import type { StepProps } from './step';

export function StepPhoto({ draft, update, onBack, onNext }: StepProps) {
  const t = useTranslations('loss');
  const flow = useTranslations('flow');
  const [tried, setTried] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const { photo, values } = draft;
  const name = values.name.trim() || t('yourAnimal');
  const choose = (dataUrl: string) =>
    update({ photo: { dataUrl, focal: FACE_GUESS }, photoSent: false });

  return (
    <StepForm
      title={t('photo', { name })}
      onBack={onBack}
      onNext={() => {
        setTried(true);
        if (photo) onNext();
      }}
      action={
        <Button type="submit" loading={preparing}>
          {flow('next')}
        </Button>
      }
    >
      <div className={styles.body}>
        {photo ? (
          <div className={styles.photo}>
            <FaceField
              src={photo.dataUrl}
              name={name}
              value={photo.focal}
              onChange={(focal) => update({ photo: { ...photo, focal } })}
            />
            {/* The one there is stays until another is chosen. */}
            <PhotoInput
              title={t('otherPhoto')}
              detail={t('takeDetail')}
              onPreparing={setPreparing}
              onPhoto={choose}
            />
          </div>
        ) : (
          <div className={styles.photo}>
            <PhotoInput
              large
              title={t('takePhoto')}
              detail={t('takeDetail')}
              error={tried && !preparing && t('photoMissing')}
              onPreparing={setPreparing}
              onPhoto={choose}
            />
            <p className={styles.hint}>{t('photoHint')}</p>
          </div>
        )}
      </div>
    </StepForm>
  );
}
