'use client';

import { Trash } from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { chipOf, commentProblem } from '../../drafts/payload';
import type { SightingDraft } from '../../drafts/sighting-draft';
import { Block, Question, TopBar } from '../../ui/Block';
import { Button } from '../../ui/Button';
import { FacePointPicker } from '../../ui/FacePointPicker';
import { StepDachshund } from '../../ui/pack/StepDachshund';
import { Switch } from '../../ui/Switch';
import { TextField } from '../../ui/TextField';
import { PhotoInput } from './PhotoInput';
import { FACE_GUESS } from '../../ui/focal';
import styles from './Sighting.module.css';
import { Traits } from './Traits';

interface Props {
  draft: SightingDraft;
  update: (changes: Partial<SightingDraft>) => void;
  onBack: () => void;
  onNext: () => void;
}

export function StepPhoto({ draft, update, onBack, onNext }: Props) {
  const t = useTranslations('sighting');
  const { photo, comment, chipNumber } = draft;
  const badComment = commentProblem(comment);
  const badChip = chipNumber.trim() !== '' && !chipOf(chipNumber);
  const [preparing, setPreparing] = useState(false);

  return (
    <>
      <Block>
        <TopBar onBack={onBack} step={{ step: 3, total: 4 }} />
        <Question title={t('step3')}>{t('step3Lead')}</Question>
        <StepDachshund step={3} />
      </Block>
      <div className={styles.body}>
        {photo ? (
          <>
            <h2 className={styles.faceTitle}>{t('face')}</h2>
            <FacePointPicker
              src={photo.dataUrl}
              name={t('faceName')}
              value={photo.focal}
              onChange={(focal) => update({ photo: { ...photo, focal } })}
            />
            <Switch
              label={t('sensitive')}
              detail={t('sensitiveDetail')}
              checked={photo.sensitive}
              onChange={(sensitive) => update({ photo: { ...photo, sensitive } })}
            />
            <Button
              variant="text"
              icon={<Trash weight="bold" aria-hidden="true" />}
              onClick={() => update({ photo: undefined })}
            >
              {t('removePhoto')}
            </Button>
          </>
        ) : (
          <PhotoInput
            onPreparing={setPreparing}
            onPhoto={(dataUrl) =>
              update({ photo: { dataUrl, focal: FACE_GUESS, sensitive: false } })
            }
          />
        )}
        <TextField
          multiline
          label={t('comment')}
          placeholder={t('commentPlaceholder')}
          value={comment}
          maxLength={500}
          error={badComment ? t('commentContact') : undefined}
          onChange={(event) => update({ comment: event.target.value })}
        />
        <Traits value={draft} onChange={update} />
        {draft.inCustody && (
          <TextField
            label={t('chip')}
            value={chipNumber}
            inputMode="numeric"
            autoComplete="off"
            error={badChip ? t('chipInvalid') : undefined}
            onChange={(event) => update({ chipNumber: event.target.value })}
          />
        )}
      </div>
      <div className={styles.bottom}>
        <Button
          loading={preparing}
          onClick={() => {
            if (!badComment && !badChip) onNext();
          }}
        >
          {t('next')}
        </Button>
      </div>
    </>
  );
}
