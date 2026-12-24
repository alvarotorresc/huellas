'use client';

import type { Species } from '@huellas/shared';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { Button } from '../../ui/Button';
import { KindSwitch } from './Kind';
import styles from './Sighting.module.css';
import { SpeciesPicker } from './SpeciesPicker';
import { StepForm } from './StepForm';

interface Props {
  species: Species | undefined;
  inCustody: boolean;
  onSpecies: (species: Species) => void;
  onKind: (inCustody: boolean) => void;
  onNext: () => void;
  notice: ReactNode;
}

export function StepAnimal({ species, inCustody, onSpecies, onKind, onNext, notice }: Props) {
  const t = useTranslations('sighting');
  const flow = useTranslations('flow');
  const [tried, setTried] = useState(false);

  return (
    <>
      {notice}
      <StepForm
        title={t(inCustody ? 'animalFound' : 'animalSeen')}
        onNext={() => {
          setTried(true);
          if (species) onNext();
        }}
        action={<Button type="submit">{flow('next')}</Button>}
      >
        <div className={styles.body}>
          <SpeciesPicker
            value={species}
            onChange={onSpecies}
            problem={tried && !species && flow('speciesMissing')}
          />
          <KindSwitch inCustody={inCustody} onChange={onKind} />
        </div>
      </StepForm>
    </>
  );
}
