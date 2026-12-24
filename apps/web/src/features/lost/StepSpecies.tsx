'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { commentProblem } from '../../drafts/payload';
import { Button } from '../../ui/Button';
import { TextField } from '../../ui/TextField';
import { SpeciesPicker } from '../sighting/SpeciesPicker';
import { StepForm } from '../sighting/StepForm';
import styles from './Lost.module.css';
import type { StepProps } from './step';

interface Props extends Omit<StepProps, 'onBack'> {
  /** Only for whoever could have chosen one of their animals instead. */
  onBack?: () => void;
  signedIn: boolean;
  onSignIn: () => void;
}

export function StepSpecies({ draft, update, onBack, onNext, signedIn, onSignIn }: Props) {
  const t = useTranslations('loss');
  const flow = useTranslations('flow');
  const [tried, setTried] = useState(false);
  const { values } = draft;
  const badName = commentProblem(values.name);

  return (
    <StepForm
      title={t('species')}
      onBack={onBack}
      onNext={() => {
        setTried(true);
        if (values.species && !badName) onNext();
      }}
      action={<Button type="submit">{flow('next')}</Button>}
    >
      <div className={styles.body}>
        <SpeciesPicker
          value={values.species}
          onChange={(species) => update({ values: { ...values, species, breedKey: undefined } })}
          problem={tried && !values.species && flow('speciesMissing')}
        />
        <TextField
          label={t('name')}
          placeholder={t('namePlaceholder')}
          hint={t('nameHint')}
          value={values.name}
          maxLength={50}
          autoComplete="off"
          autoCapitalize="words"
          enterKeyHint="next"
          error={badName ? t('nameContact') : undefined}
          onChange={(event) => update({ values: { ...values, name: event.target.value } })}
        />
        {!signedIn && (
          <p>
            <button type="button" className={styles.link} onClick={onSignIn}>
              {t('haveProfile')}
            </button>
          </p>
        )}
      </div>
    </StepForm>
  );
}
