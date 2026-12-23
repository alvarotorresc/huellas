// The description of an animal as a form holds it, and as the API takes it.
import { UNKNOWN_ANIMAL } from '@huellas/shared';
import type { AnimalDto, CreateAnimal, Species } from '@huellas/shared';
import { chipOf } from '../../drafts/payload';
import type { TraitValues } from '../sighting/Traits';

export interface AnimalValues extends TraitValues {
  species?: Species;
  name: string;
  breedKey?: string;
  marksNote: string;
  chipNumber: string;
}

export const EMPTY_ANIMAL: AnimalValues = {
  name: '',
  colors: [],
  marks: [],
  noMarksSeen: false,
  marksNote: '',
  chipNumber: '',
};

export function valuesOf(animal: AnimalDto): AnimalValues {
  return {
    species: animal.species,
    name: animal.name ?? '',
    breedKey: animal.breedKey ?? undefined,
    size: animal.size ?? undefined,
    sex: animal.sex ?? undefined,
    colors: animal.colors,
    coatLength: animal.coatLength ?? undefined,
    collar: animal.collar ?? undefined,
    collarColor: animal.collarColor ?? undefined,
    marks: animal.marks,
    noMarksSeen: false,
    marksNote: animal.marksNote ?? '',
    chipNumber: animal.chipNumber ?? '',
  };
}

export const badChip = ({ chipNumber }: Pick<AnimalValues, 'chipNumber'>): boolean =>
  chipNumber.trim() !== '' && !chipOf(chipNumber);

/** `null` until the species is chosen. */
export function animalOf(values: AnimalValues): CreateAnimal | null {
  const { species, collar } = values;
  if (!species) return null;
  return {
    ...UNKNOWN_ANIMAL,
    species,
    name: values.name.trim() || null,
    breedKey: values.breedKey ?? null,
    size: values.size ?? null,
    sex: values.sex ?? null,
    colors: values.colors,
    coatLength: values.coatLength ?? null,
    collar: collar ?? null,
    collarColor: collar === 'YES' ? (values.collarColor ?? null) : null,
    marks: values.marks,
    marksNote: values.marksNote.trim() || null,
    chipNumber: chipOf(values.chipNumber) ?? null,
  };
}
