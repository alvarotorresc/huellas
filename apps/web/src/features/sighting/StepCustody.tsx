'use client';

import { Eye, HandHeart } from '@phosphor-icons/react/dist/ssr';
import { CATALOG_TEXTS, SPECIES } from '@huellas/shared';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import type { ReactNode } from 'react';
import type { SightingDraft } from '../../drafts/sighting-draft';
import { Block, Question, TopBar } from '../../ui/Block';
import { ChipGroup } from '../../ui/ChipGroup';
import { OptionCard } from '../../ui/OptionCard';
import { StepDachshund } from '../../ui/pack/StepDachshund';
import styles from './Sighting.module.css';

interface Props {
  draft: SightingDraft;
  update: (changes: Partial<SightingDraft>) => void;
  onBack: () => void;
  onNext: () => void;
  notice: ReactNode;
}

/** The animal and whether it is with you: two taps. */
export function StepCustody({ draft, update, onBack, onNext, notice }: Props) {
  const t = useTranslations('sighting');
  const locale = useLocale();
  const [missing, setMissing] = useState(false);

  const answer = (inCustody: boolean) => {
    if (!draft.species) {
      setMissing(true);
      return;
    }
    update({ inCustody });
    onNext();
  };

  return (
    <>
      <Block className={styles.tall}>
        <TopBar onBack={onBack} step={{ step: 1, total: 4 }} />
        {notice}
        <Question title={t('step1')} />
        <div className={styles.species}>
          <ChipGroup
            label={t('species')}
            showLabel
            value={draft.species}
            onChange={(species) => {
              setMissing(false);
              update({ species });
            }}
            options={SPECIES.map((value) => ({
              value,
              label: CATALOG_TEXTS[locale].species[value],
            }))}
          />
          <p role="alert" className={styles.error}>
            {missing && t('pickSpecies')}
          </p>
        </div>
        <div className={styles.walker}>
          <StepDachshund step={1} tall />
        </div>
      </Block>
      <div className={styles.answers}>
        <OptionCard
          icon={Eye}
          title={t('noTitle')}
          detail={t('noDetail')}
          onClick={() => answer(false)}
        />
        <OptionCard
          icon={HandHeart}
          title={t('yesTitle')}
          detail={t('yesDetail')}
          onClick={() => answer(true)}
        />
      </div>
    </>
  );
}
