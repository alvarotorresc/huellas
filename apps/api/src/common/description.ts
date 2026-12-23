// The closed fields that describe an animal, as a profile and as the copy that a
// report keeps of it.
import { animalDescription } from '@huellas/shared';
import type { AnimalDescription, UpdateAnimal } from '@huellas/shared';
import { parseInput } from './validation.js';

/** Just the description, out of a row that holds more. */
export function descriptionOf(row: AnimalDescription): AnimalDescription {
  const {
    species,
    name,
    breedKey,
    size,
    sex,
    colors,
    coatLength,
    collar,
    collarColor,
    marks,
    marksNote,
    chipNumber,
  } = row;
  return {
    species,
    name,
    breedKey,
    size,
    sex,
    colors,
    coatLength,
    collar,
    collarColor,
    marks,
    marksNote,
    chipNumber,
  };
}

/** The description after a partial edit, dropping what the edit leaves without sense. */
export function editDescription(
  current: AnimalDescription,
  changes: UpdateAnimal,
): AnimalDescription {
  const result = { ...current, ...changes };
  if (result.species !== current.species && changes.breedKey === undefined) result.breedKey = null;
  if (result.collar !== 'YES' && changes.collarColor === undefined) result.collarColor = null;
  return parseInput(animalDescription, result);
}
