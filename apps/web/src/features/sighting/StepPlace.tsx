'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { momentOf } from '../../drafts/payload';
import { TIME_CHOICES } from '../../drafts/sighting-draft';
import type { SightingDraft } from '../../drafts/sighting-draft';
import { Block, Question, TopBar } from '../../ui/Block';
import { Button } from '../../ui/Button';
import { StepDachshund } from '../../ui/pack/StepDachshund';
import { PlaceFields, placeProblem } from '../places/PlaceFields';
import type { PlaceProblem, PlaceValue } from '../places/PlaceFields';
import styles from './Sighting.module.css';

const PROBLEMS = {
  place: 'placeMissing',
  time: 'dateMissing',
  date: 'dateMissing',
  future: 'dateFuture',
} as const;

interface Props {
  draft: SightingDraft;
  update: (changes: Partial<SightingDraft>) => void;
  onBack: () => void;
  onNext: () => void;
}

export function StepPlace({ draft, update, onBack, onNext }: Props) {
  const t = useTranslations('sighting');
  const [problem, setProblem] = useState<PlaceProblem>();

  const change = (changes: PlaceValue) => {
    setProblem(undefined);
    update(changes);
  };

  const next = () => {
    const found = placeProblem(draft);
    if (found) {
      setProblem(found);
      return;
    }
    if (draft.timeChoice !== 'other' && !draft.occurredAt) {
      update({ occurredAt: momentOf(draft.timeChoice) });
    }
    onNext();
  };

  return (
    <>
      <Block>
        <TopBar onBack={onBack} step={{ step: 2, total: 4 }} />
        <Question title={t('step2')} />
        <StepDachshund step={2} />
      </Block>
      <PlaceFields
        value={draft}
        onChange={change}
        choices={TIME_CHOICES}
        mapLabel={t('mapLabel')}
        whenLabel={t('when')}
        note={t('zoneNote')}
      />
      <div className={styles.bottom}>
        <p role="alert" className={styles.error}>
          {problem && t(PROBLEMS[problem])}
        </p>
        <Button onClick={next}>{t('next')}</Button>
      </div>
    </>
  );
}
