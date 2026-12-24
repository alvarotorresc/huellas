'use client';

import { useTranslations } from 'next-intl';
import { Button } from '../../ui/Button';
import { FacePointPicker } from '../../ui/FacePointPicker';
import { PhotoInput } from '../sighting/PhotoInput';
import { FACE_GUESS } from '../../ui/focal';
import { StepHead } from '../shell/FlowFrame';
import styles from './Lost.module.css';
import type { StepProps } from './step';

export function StepPhoto({ draft, update, onBack, onNext }: StepProps) {
  const t = useTranslations('loss');
  const { photo, values } = draft;
  const name = values.name.trim() || t('yourAnimal');

  return (
    <>
      <StepHead title={t(photo ? 'face' : 'photo')} onBack={onBack}>
        {t(photo ? 'faceLead' : 'photoLead')}
      </StepHead>
      <div className={styles.body}>
        {photo ? (
          <>
            <FacePointPicker
              src={photo.dataUrl}
              name={name}
              value={photo.focal}
              onChange={(focal) => update({ photo: { ...photo, focal } })}
            />
            <Button variant="text" onClick={() => update({ photo: undefined, photoSent: false })}>
              {t('otherPhoto')}
            </Button>
          </>
        ) : (
          <PhotoInput
            title={t('takePhoto')}
            onPhoto={(dataUrl) =>
              update({ photo: { dataUrl, focal: FACE_GUESS }, photoSent: false })
            }
          />
        )}
      </div>
      {photo && (
        <div className={styles.bottom}>
          <Button onClick={onNext}>{t('next')}</Button>
        </div>
      )}
    </>
  );
}
