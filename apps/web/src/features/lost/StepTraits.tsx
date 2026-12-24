'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '../../ui/Button';
import { AnimalFields } from '../animals/AnimalFields';
import { badChip } from '../animals/fields';
import { StepHead } from '../shell/FlowFrame';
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
      <StepHead title={t('traits')} onBack={onBack}>
        {t('traitsLead')}
      </StepHead>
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
