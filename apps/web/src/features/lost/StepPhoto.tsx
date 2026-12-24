'use client';

import { useTranslations } from 'next-intl';
import { Block, Question, TopBar } from '../../ui/Block';
import { Button } from '../../ui/Button';
import { FacePointPicker } from '../../ui/FacePointPicker';
import { StepDachshund } from '../../ui/pack/StepDachshund';
import { PhotoInput } from '../sighting/PhotoInput';
import { FACE_GUESS } from '../../ui/focal';
import styles from './Lost.module.css';
import type { StepProps } from './step';

export function StepPhoto({ draft, update, onBack, onNext }: StepProps) {
  const t = useTranslations('loss');
  const { photo, values } = draft;
  const name = values.name.trim() || t('yourAnimal');

  return (
    <>
      <Block>
        <TopBar onBack={onBack} step={draft.animalId ? undefined : { step: 2, total: 4 }} />
        <Question title={t(photo ? 'face' : 'photo')}>
          {t(photo ? 'faceLead' : 'photoLead')}
        </Question>
        {!photo && <StepDachshund step={2} />}
      </Block>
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
