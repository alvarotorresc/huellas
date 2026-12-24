import { z } from 'zod';
import { catalog, isValidBreed } from '../catalogs/index.js';
import {
  ANIMAL_STATUSES,
  COAT_LENGTHS,
  COLLAR_COLORS,
  COLLAR_STATUSES,
  COLORS,
  MARKS,
  REPORT_STATUSES,
  SEXES,
  SIZES,
  SPECIES,
} from '../domain/enums.js';
import type { CollarColor, CollarStatus, Species } from '../domain/enums.js';
import { parseChipNumber } from '../text/chip.js';
import { optionalText } from './fields.js';
import { photoSchema } from './photos.js';

/** Breeds are a list per country, and Spain is the only one open. */
const BREED_COUNTRY = 'ES';

/** A microchip number, written in any grouping. */
export const chipNumber = z.string().transform((value, context) => {
  const number = parseChipNumber(value);
  if (number) return number;
  context.addIssue({ code: 'custom', message: 'invalid_chip' });
  return z.NEVER;
});

const unique = <T>(values: T[]) => new Set(values).size === values.length;

/** The closed fields that describe an animal. `null` and `[]` mean "I do not know". */
export const animalShape = {
  species: z.enum(SPECIES),
  name: optionalText(50),
  breedKey: z.string().max(60).nullable(),
  size: z.enum(SIZES).nullable(),
  sex: z.enum(SEXES).nullable(),
  colors: z.array(z.enum(COLORS)).max(catalog.colors.max).refine(unique),
  coatLength: z.enum(COAT_LENGTHS).nullable(),
  collar: z.enum(COLLAR_STATUSES).nullable(),
  collarColor: z.enum(COLLAR_COLORS).nullable(),
  marks: z.array(z.enum(MARKS)).refine(unique),
  marksNote: optionalText(500),
  chipNumber: chipNumber.nullable(),
};

/** The rules between fields: the breed is of the species and only a collar has a colour. */
export function checkDescription(
  animal: {
    species: Species;
    breedKey?: string | null;
    collar?: CollarStatus | null;
    collarColor?: CollarColor | null;
  },
  context: z.RefinementCtx,
): void {
  if (animal.breedKey && !isValidBreed(BREED_COUNTRY, animal.species, animal.breedKey)) {
    context.addIssue({ code: 'custom', path: ['breedKey'], message: 'Unknown breed' });
  }
  if (animal.collarColor && animal.collar !== 'YES') {
    context.addIssue({ code: 'custom', path: ['collarColor'], message: 'There is no collar' });
  }
}

/** A whole description, with the rules between its fields. */
export const animalDescription = z.strictObject(animalShape).superRefine(checkDescription);
export type AnimalDescription = z.infer<typeof animalDescription>;

/** What is unknown about an animal until somebody says it. */
export const UNKNOWN_ANIMAL = {
  name: null,
  breedKey: null,
  size: null,
  sex: null,
  colors: [],
  coatLength: null,
  collar: null,
  collarColor: null,
  marks: [],
  marksNote: null,
  chipNumber: null,
} satisfies Omit<AnimalDescription, 'species'>;

export const createAnimalSchema = z.strictObject(animalShape).partial().required({ species: true });
export type CreateAnimal = z.infer<typeof createAnimalSchema>;

export const updateAnimalSchema = z.strictObject(animalShape).partial();
export type UpdateAnimal = z.infer<typeof updateAnimalSchema>;

/** A report in the history of an animal. Drafts have no code yet. */
const animalReportSchema = z.strictObject({
  id: z.uuid(),
  code: z.string().nullable(),
  status: z.enum(REPORT_STATUSES),
  lostAt: z.iso.datetime().nullable(),
});

/** An animal as its owner sees it. */
export const animalSchema = z.strictObject({
  id: z.uuid(),
  /** With the display prefix. */
  code: z.string(),
  status: z.enum(ANIMAL_STATUSES),
  species: z.enum(SPECIES),
  name: z.string().nullable(),
  breedKey: z.string().nullable(),
  size: z.enum(SIZES).nullable(),
  sex: z.enum(SEXES).nullable(),
  colors: z.array(z.enum(COLORS)),
  coatLength: z.enum(COAT_LENGTHS).nullable(),
  collar: z.enum(COLLAR_STATUSES).nullable(),
  collarColor: z.enum(COLLAR_COLORS).nullable(),
  marks: z.array(z.enum(MARKS)),
  marksNote: z.string().nullable(),
  chipNumber: z.string().nullable(),
  photos: z.array(photoSchema),
  /** Newest first. */
  reports: z.array(animalReportSchema),
});
export type AnimalDto = z.infer<typeof animalSchema>;
