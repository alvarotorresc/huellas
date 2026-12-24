'use client';

// The questions that describe an animal of one's own.
import { CATALOG_TEXTS, SPECIES } from '@huellas/shared';
import type { Locale } from '@huellas/shared';
import { useLocale, useTranslations } from 'next-intl';
import { useId } from 'react';
import { ChipGroup } from '../../ui/ChipGroup';
import { TextField } from '../../ui/TextField';
import { Traits } from '../sighting/Traits';
import { badChip } from './fields';
import type { AnimalValues } from './fields';
import styles from './Animals.module.css';

interface Props {
  value: AnimalValues;
  onChange: (changes: Partial<AnimalValues>) => void;
  /** Once chosen, the species of a saved animal is not asked again. */
  fixedSpecies?: boolean;
}

export function AnimalFields({ value, onChange, fixedSpecies = false }: Props) {
  const t = useTranslations('animals');
  const texts = CATALOG_TEXTS[useLocale() as Locale];
  const breedId = useId();
  const { species } = value;

  return (
    <div className={styles.fields}>
      {!fixedSpecies && (
        <ChipGroup
          label={t('species')}
          showLabel
          value={species}
          onChange={(next) => onChange({ species: next, breedKey: undefined })}
          options={SPECIES.map((option) => ({ value: option, label: texts.species[option] }))}
        />
      )}
      <TextField
        label={t('name')}
        value={value.name}
        maxLength={50}
        autoComplete="off"
        autoCapitalize="words"
        enterKeyHint="next"
        onChange={(event) => onChange({ name: event.target.value })}
      />
      <Traits value={value} onChange={onChange} essentials moreLabel={t('more')}>
        {species && (
          <div className={styles.select}>
            <label htmlFor={breedId}>{t('breed')}</label>
            <select
              id={breedId}
              value={value.breedKey ?? ''}
              onChange={(event) => onChange({ breedKey: event.target.value || undefined })}
            >
              <option value="">{t('noBreed')}</option>
              {Object.entries(texts.breeds[species]).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </div>
        )}
        <TextField
          multiline
          label={t('marksNote')}
          placeholder={t('marksNoteHint')}
          value={value.marksNote}
          maxLength={500}
          onChange={(event) => onChange({ marksNote: event.target.value })}
        />
        <TextField
          label={t('chip')}
          value={value.chipNumber}
          inputMode="numeric"
          autoComplete="off"
          hint={t('chipHint')}
          privateHint
          error={badChip(value) ? t('chipInvalid') : undefined}
          onChange={(event) => onChange({ chipNumber: event.target.value })}
        />
      </Traits>
    </div>
  );
}
