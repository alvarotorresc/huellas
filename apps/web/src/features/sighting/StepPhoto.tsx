'use client';

import { Trash } from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { chipOf, commentProblem } from '../../drafts/payload';
import type { SightingDraft } from '../../drafts/sighting-draft';
import { Button } from '../../ui/Button';
import { FACE_GUESS } from '../../ui/focal';
import { Switch } from '../../ui/Switch';
import { TextField } from '../../ui/TextField';
import { FaceField } from './FaceField';
import { PhotoInput } from './PhotoInput';
import styles from './Sighting.module.css';
import { StepForm } from './StepForm';
import { Traits } from './Traits';

interface Props {
  draft: SightingDraft;
  update: (changes: Partial<SightingDraft>) => void;
  onBack: () => void;
  onNext: () => void;
}

export function StepPhoto({ draft, update, onBack, onNext }: Props) {
  const t = useTranslations('sighting');
  const flow = useTranslations('flow');
  const { photo, comment, chipNumber } = draft;
  const badComment = commentProblem(comment);
  const badChip = chipNumber.trim() !== '' && !chipOf(chipNumber);
  const [preparing, setPreparing] = useState(false);
  const empty = !photo && draft.colors.length === 0;

  return (
    <StepForm
      title={t('step3')}
      lead={t('step3Lead')}
      onBack={onBack}
      onNext={() => {
        if (!badComment && !badChip && !preparing) onNext();
      }}
      action={
        <Button type="submit" loading={preparing}>
          {empty ? t('nextWithout') : flow('next')}
        </Button>
      }
    >
      <div className={styles.body}>
        {photo ? (
          <div className={styles.photo}>
            <FaceField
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
              variant="secondary"
              inline
              small
              icon={<Trash weight="bold" aria-hidden="true" />}
              onClick={() => update({ photo: undefined })}
            >
              {t('removePhoto')}
            </Button>
          </div>
        ) : (
          <PhotoInput
            large
            onPreparing={setPreparing}
            onPhoto={(dataUrl) =>
              update({ photo: { dataUrl, focal: FACE_GUESS, sensitive: false } })
            }
          />
        )}
        <Traits value={draft} onChange={update} essentials plain moreLabel={t('moreSeen')} />
        <TextField
          multiline
          label={t('comment')}
          placeholder={t('commentPlaceholder')}
          value={comment}
          maxLength={500}
          error={badComment ? t('commentContact') : undefined}
          onChange={(event) => update({ comment: event.target.value })}
        />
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
    </StepForm>
  );
}
