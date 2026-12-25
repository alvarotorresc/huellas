'use client';

import {
  CATALOG_TEXTS,
  COAT_LENGTHS,
  COLLAR_COLORS,
  COLLAR_STATUSES,
  SEXES,
  SIZES,
} from '@levy/shared';
import type { Locale } from '@levy/shared';
import { CaretDown } from '@phosphor-icons/react/dist/ssr';
import { useLocale, useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { commentProblem } from '../../drafts/payload';
import { Button } from '../../ui/Button';
import { ColorPicker } from '../../ui/ColorPicker';
import { MarksPicker } from '../../ui/MarksPicker';
import { TextField } from '../../ui/TextField';
import { badChip } from '../animals/fields';
import type { AnimalValues } from '../animals/fields';
import { Problem } from '../sighting/Problem';
import { StepForm } from '../sighting/StepForm';
import { Choice } from '../sighting/Traits';
import styles from './Lost.module.css';
import type { StepProps } from './step';

export function StepTraits({ draft, update, onBack, onNext }: StepProps) {
  const t = useTranslations('loss');
  const flow = useTranslations('flow');
  const seen = useTranslations('sighting');
  const own = useTranslations('animals');
  const choice = useTranslations('choice');
  const texts = CATALOG_TEXTS[useLocale() as Locale];
  const breedId = useId();
  const [tried, setTried] = useState(false);
  const [more, setMore] = useState(false);
  const { values } = draft;
  const { species } = values;
  const wrongChip = badChip(values);
  const badNote = commentProblem(values.marksNote);
  const badName = commentProblem(values.name);
  const change = (changes: Partial<AnimalValues>) => update({ values: { ...values, ...changes } });

  const next = () => {
    setTried(true);
    // What has to be put right must be in sight.
    if (wrongChip) setMore(true);
    const complete = values.colors.length > 0 && values.size;
    if (complete && !wrongChip && !badNote && !badName) onNext();
  };

  return (
    <StepForm
      title={t('traits', { name: values.name.trim() || t('yourAnimal') })}
      onBack={onBack}
      onNext={next}
      action={<Button type="submit">{flow('next')}</Button>}
    >
      <div className={styles.body}>
        {/* From a profile the first step, where the name goes, is not asked. */}
        {draft.animalId && (
          <TextField
            label={t('name')}
            value={values.name}
            maxLength={50}
            autoComplete="off"
            autoCapitalize="words"
            error={badName ? t('nameContact') : undefined}
            onChange={(event) => change({ name: event.target.value })}
          />
        )}
        <div data-field>
          <ColorPicker plain value={values.colors} onChange={(colors) => change({ colors })} />
          <Problem>{tried && values.colors.length === 0 && t('colorMissing')}</Problem>
        </div>
        <div data-field>
          <Choice
            plain
            label={seen('size')}
            values={SIZES}
            texts={texts.sizes.values}
            value={values.size}
            onChange={(size) => change({ size })}
          />
          <Problem>{tried && !values.size && t('sizeMissing')}</Problem>
        </div>
        <div className={styles.pair}>
          <Choice
            plain
            label={seen('sex')}
            values={SEXES}
            texts={texts.sexes.values}
            absent={choice('unknown')}
            value={values.sex}
            onChange={(sex) => change({ sex })}
          />
          <Choice
            plain
            label={seen('coat')}
            values={COAT_LENGTHS}
            texts={texts.coatLengths.values}
            absent={choice('unknown')}
            value={values.coatLength}
            onChange={(coatLength) => change({ coatLength })}
          />
        </div>
        <div className={styles.pair}>
          <Choice
            plain
            label={seen('collar')}
            values={COLLAR_STATUSES}
            texts={texts.collar.values}
            absent={choice('unknown')}
            value={values.collar}
            onChange={(collar) => change({ collar, collarColor: undefined })}
          />
          {values.collar === 'YES' && (
            <Choice
              plain
              label={seen('collarColor')}
              values={COLLAR_COLORS}
              texts={texts.collarColors.values}
              absent={choice('unknown')}
              value={values.collarColor}
              onChange={(collarColor) => change({ collarColor })}
            />
          )}
        </div>
        <TextField
          multiline
          label={t('note')}
          hint={t('noteHint')}
          placeholder={t('notePlaceholder')}
          value={values.marksNote}
          maxLength={500}
          error={badNote ? t('noteContact') : undefined}
          onChange={(event) => change({ marksNote: event.target.value })}
        />
        <details
          className={styles.more}
          open={more}
          onToggle={(event) => setMore(event.currentTarget.open)}
        >
          <summary>
            {t('more')}
            <CaretDown weight="bold" aria-hidden="true" />
          </summary>
          <div>
            {species && (
              <div className={styles.select}>
                <label htmlFor={breedId}>{own('breed')}</label>
                <select
                  id={breedId}
                  value={values.breedKey ?? ''}
                  onChange={(event) => change({ breedKey: event.target.value || undefined })}
                >
                  <option value="">{own('noBreed')}</option>
                  {Object.entries(texts.breeds[species]).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <MarksPicker
              own
              value={{ marks: values.marks, noMarksSeen: values.noMarksSeen }}
              onChange={change}
            />
            <TextField
              label={own('chip')}
              value={values.chipNumber}
              inputMode="numeric"
              autoComplete="off"
              hint={own('chipHint')}
              privateHint
              error={wrongChip ? own('chipInvalid') : undefined}
              onChange={(event) => change({ chipNumber: event.target.value })}
            />
          </div>
        </details>
      </div>
    </StepForm>
  );
}
