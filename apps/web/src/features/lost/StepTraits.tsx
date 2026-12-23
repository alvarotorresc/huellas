'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Block, Question, TopBar } from '../../ui/Block';
import { Button } from '../../ui/Button';
import { StepDachshund } from '../../ui/pack/StepDachshund';
import { AnimalFields } from '../animals/AnimalFields';
import { badChip } from '../animals/fields';
import styles from './Lost.module.css';
import type { StepProps } from './step';

export function StepTraits({ draft, update, onBack, onNext }: StepProps) {
  const t = useTranslations('loss');
  const [problem, setProblem] = useState(false);
  const { values } = draft;

  const next = () => {
    if (values.colors.length === 0 || !values.size) {
      setProblem(true);
      return;
    }
    if (!badChip(values)) onNext();
  };

  return (
    <>
      <Block>
        <TopBar onBack={onBack} step={draft.animalId ? undefined : { step: 3, total: 4 }} />
        <Question title={t('traits')}>{t('traitsLead')}</Question>
        <StepDachshund step={3} />
      </Block>
      <div className={styles.body}>
        <AnimalFields
          value={values}
          fixedSpecies
          onChange={(changes) => {
            setProblem(false);
            update({ values: { ...values, ...changes } });
          }}
        />
      </div>
      <div className={styles.bottom}>
        <p role="alert" className={styles.error}>
          {problem && t('traitsMissing')}
        </p>
        <Button onClick={next}>{t('next')}</Button>
      </div>
    </>
  );
}
