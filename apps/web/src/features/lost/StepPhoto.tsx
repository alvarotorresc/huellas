'use client';

import { ArrowCounterClockwise } from '@phosphor-icons/react/dist/ssr';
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
            <Button
              variant="secondary"
              inline
              small
              icon={<ArrowCounterClockwise weight="bold" aria-hidden="true" />}
              onClick={() => {
                setTried(false);
                update({ photo: undefined, photoSent: false });
              }}
            >
              {t('otherPhoto')}
            </Button>
          </div>
        ) : (
          <div className={styles.photo}>
            <PhotoInput
              large
              title={t('takePhoto')}
              detail={t('takeDetail')}
              error={tried && !preparing && t('photoMissing')}
              onPreparing={setPreparing}
              onPhoto={(dataUrl) =>
                update({ photo: { dataUrl, focal: FACE_GUESS }, photoSent: false })
              }
            />
            <p className={styles.hint}>{t('photoHint')}</p>
          </div>
        )}
      </div>
    </StepForm>
  );
}
