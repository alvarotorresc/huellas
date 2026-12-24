'use client';

import { Cat, Dog } from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import { Button } from '../../ui/Button';
import { OptionCard } from '../../ui/OptionCard';
import { StepHead } from '../shell/FlowFrame';
import styles from './Lost.module.css';
import type { StepProps } from './step';

interface Props extends StepProps {
  signedIn: boolean;
  onSignIn: () => void;
}

/** One tap answers and moves on. */
export function StepSpecies({ draft, update, onBack, onNext, signedIn, onSignIn }: Props) {
  const t = useTranslations('loss');
  const choose = (species: 'DOG' | 'CAT') => {
    update({ values: { ...draft.values, species, breedKey: undefined } });
    onNext();
  };

  return (
    <>
      <StepHead title={t('species')} onBack={onBack}>
        {t('speciesLead')}
      </StepHead>
      <div className={styles.body}>
        <OptionCard icon={Dog} title={t('dog')} onClick={() => choose('DOG')} />
        <OptionCard icon={Cat} title={t('cat')} onClick={() => choose('CAT')} />
        {!signedIn && (
          <Button variant="text" onClick={onSignIn}>
            {t('haveProfile')}
          </Button>
        )}
      </div>
    </>
  );
}
