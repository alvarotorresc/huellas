'use client';

// A dog or a cat: the first answer of every form, large enough not to miss.
import { CATALOG_TEXTS, SPECIES } from '@huellas/shared';
import type { Locale, Species } from '@huellas/shared';
import { Cat, Dog } from '@phosphor-icons/react/dist/ssr';
import { useLocale, useTranslations } from 'next-intl';
import { useId } from 'react';
import { Problem } from './Problem';
import styles from './SpeciesPicker.module.css';

interface Props {
  value: Species | undefined;
  onChange: (species: Species) => void;
  problem?: string | false;
}

export function SpeciesPicker({ value, onChange, problem }: Props) {
  const t = useTranslations('sighting');
  const texts = CATALOG_TEXTS[useLocale() as Locale].species;
  const groupId = useId();

  return (
    <fieldset className={styles.group} data-field>
      <legend className={styles.legend}>{t('species')}</legend>
      <div className={styles.options}>
        {SPECIES.map((species) => {
          const Glyph = species === 'CAT' ? Cat : Dog;
          return (
            <label key={species} className={styles.option}>
              <input
                type="radio"
                className="visually-hidden"
                name={groupId}
                checked={species === value}
                onChange={() => onChange(species)}
              />
              <span>
                <Glyph weight="bold" aria-hidden="true" />
                {texts[species]}
              </span>
            </label>
          );
        })}
      </div>
      <Problem>{problem}</Problem>
    </fieldset>
  );
}
