'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { momentOf } from '../../drafts/payload';
import { TIME_CHOICES } from '../../drafts/sighting-draft';
import type { SightingDraft } from '../../drafts/sighting-draft';
import { Button } from '../../ui/Button';
import { PlaceFields, placeProblem } from '../places/PlaceFields';
import type { PlaceProblem, PlaceValue } from '../places/PlaceFields';
import { StepForm } from './StepForm';

const TIME_PROBLEMS = {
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
  const flow = useTranslations('flow');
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
    <StepForm
      title={t('step2')}
      onBack={onBack}
      onNext={next}
      action={<Button type="submit">{flow('next')}</Button>}
    >
      <PlaceFields
        value={draft}
        onChange={change}
        choices={TIME_CHOICES}
        whereLabel={t(draft.inCustody ? 'whereFound' : 'whereSeen')}
        mapLabel={t('mapLabel')}
        whenLabel={t('when')}
        note={t('zoneNote')}
        placeError={problem === 'place' && t('placeMissing')}
        timeError={problem && problem !== 'place' && t(TIME_PROBLEMS[problem])}
      />
    </StepForm>
  );
}
