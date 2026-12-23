'use client';

// The description of an animal in adoption, with what only those have.
import { CATALOG_TEXTS, SEXES, SIZES, SPECIES } from '@huellas/shared';
import type { Color, Locale, Sex, ShelterAnimal, Size, Species } from '@huellas/shared';
import { useLocale, useTranslations } from 'next-intl';
import { ChipGroup } from '../../ui/ChipGroup';
import { ColorPicker } from '../../ui/ColorPicker';
import { TextField } from '../../ui/TextField';
import styles from './Panel.module.css';

export interface ShelterAnimalValues {
  species?: Species;
  name: string;
  colors: Color[];
  size?: Size;
  sex?: Sex;
  age: string;
  ageUnit: 'months' | 'years';
  neutered?: 'yes' | 'no';
  temperament: string;
  requirements: string;
}

export const emptyAnimal = (): ShelterAnimalValues => ({
  name: '',
  colors: [],
  age: '',
  ageUnit: 'years',
  temperament: '',
  requirements: '',
});

export function valuesOfShelterAnimal(animal: ShelterAnimal): ShelterAnimalValues {
  const months = animal.approxAgeMonths;
  const years = months !== null && months >= 24;
  return {
    species: animal.species,
    name: animal.name ?? '',
    colors: animal.colors,
    size: animal.size ?? undefined,
    sex: animal.sex ?? undefined,
    age: months === null ? '' : String(years ? Math.floor(months / 12) : months),
    ageUnit: months === null || years ? 'years' : 'months',
    neutered: animal.neutered === null ? undefined : animal.neutered ? 'yes' : 'no',
    temperament: animal.temperament ?? '',
    requirements: animal.adoptionRequirements ?? '',
  };
}

export function animalInput(values: ShelterAnimalValues) {
  const age = Number.parseInt(values.age, 10);
  const months = Number.isNaN(age) ? null : age * (values.ageUnit === 'years' ? 12 : 1);
  return {
    species: values.species,
    name: values.name.trim() || null,
    colors: values.colors,
    size: values.size ?? null,
    sex: values.sex ?? null,
    approxAgeMonths: months === null ? null : Math.min(Math.max(months, 0), 480),
    neutered: values.neutered === undefined ? null : values.neutered === 'yes',
    temperament: values.temperament.trim() || null,
    adoptionRequirements: values.requirements.trim() || null,
  };
}

interface Props {
  values: ShelterAnimalValues;
  onChange: (values: ShelterAnimalValues) => void;
  fixedSpecies?: boolean;
  missingSpecies?: boolean;
}

export function AnimalForm({ values, onChange, fixedSpecies, missingSpecies }: Props) {
  const t = useTranslations('panel');
  const texts = CATALOG_TEXTS[useLocale() as Locale];
  const set = (changes: Partial<ShelterAnimalValues>) => onChange({ ...values, ...changes });

  return (
    <>
      {!fixedSpecies && (
        <div>
          <ChipGroup
            label={t('speciesLabel')}
            showLabel
            value={values.species}
            onChange={(species) => set({ species })}
            options={SPECIES.map((value) => ({ value, label: t(`species.${value}`) }))}
          />
          <p role="alert" className={styles.error}>
            {missingSpecies && t('speciesMissingOne')}
          </p>
        </div>
      )}
      <TextField
        label={t('name')}
        value={values.name}
        maxLength={50}
        onChange={(event) => set({ name: event.target.value })}
      />
      <ColorPicker value={values.colors} onChange={(colors) => set({ colors })} />
      <ChipGroup
        label={t('size')}
        showLabel
        value={values.size ?? ''}
        onChange={(size) => set({ size: size === '' ? undefined : size })}
        options={[
          ...SIZES.map((value) => ({ value, label: texts.sizes.values[value] })),
          { value: '' as const, label: texts.sizes.absent },
        ]}
      />
      <ChipGroup
        label={t('sex')}
        showLabel
        value={values.sex ?? ''}
        onChange={(sex) => set({ sex: sex === '' ? undefined : sex })}
        options={[
          ...SEXES.map((value) => ({ value, label: texts.sexes.values[value] })),
          { value: '' as const, label: texts.sexes.absent },
        ]}
      />
      <div className={styles.age}>
        <TextField
          label={t('age')}
          value={values.age}
          inputMode="numeric"
          onChange={(event) => set({ age: event.target.value.replace(/\D/g, '') })}
        />
        <ChipGroup
          label={t('ageUnit')}
          value={values.ageUnit}
          onChange={(ageUnit) => set({ ageUnit })}
          options={(['months', 'years'] as const).map((value) => ({
            value,
            label: t(`ageUnits.${value}`),
          }))}
        />
      </div>
      <ChipGroup
        label={t('neutered')}
        showLabel
        value={values.neutered ?? ''}
        onChange={(neutered) => set({ neutered: neutered === '' ? undefined : neutered })}
        options={[
          { value: 'yes', label: t('yes') },
          { value: 'no', label: t('no') },
          { value: '', label: t('unknown') },
        ]}
      />
      <TextField
        multiline
        label={t('temperament')}
        value={values.temperament}
        maxLength={500}
        onChange={(event) => set({ temperament: event.target.value })}
      />
      <TextField
        multiline
        label={t('requirements')}
        value={values.requirements}
        maxLength={500}
        onChange={(event) => set({ requirements: event.target.value })}
      />
    </>
  );
}
