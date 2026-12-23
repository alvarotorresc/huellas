import type { Color, Mark, Species } from '../domain/enums.js';
import data from './catalogs.json' with { type: 'json' };

interface Catalog {
  colors: {
    /** Colours that one animal or one description can have. */
    max: number;
    /** Colours that two people easily call by each other's name. */
    similarPairs: Color[][];
    patterns: Color[];
    /** Stands for a mix that cannot be named. */
    wildcard: Color;
  };
  marks: { implies: Partial<Record<Mark, Mark>> };
  breeds: Record<string, Record<Species, { mixed: string; keys: string[] }>>;
  limits: {
    photosPerAnimal: number;
    photosPerReport: number;
    photosPerSighting: number;
    alertZonesPerUser: number;
    alertZoneRadiusMeters: { min: number; max: number };
    acceptedMatchesPerDay: number;
  };
}

// The JSON file is read as plain strings; the tests check it against the enums.
export const catalog = data as Catalog;

export const limits = catalog.limits;

export interface Breed {
  key: string;
  /** The answer for an animal of no particular breed, listed first. */
  mixed: boolean;
}

export function getBreeds(country: string, species: Species): Breed[] {
  const breeds = catalog.breeds[country]?.[species];
  if (!breeds) return [];

  return [{ key: breeds.mixed, mixed: true }, ...breeds.keys.map((key) => ({ key, mixed: false }))];
}

export function isValidBreed(country: string, species: Species, key: string): boolean {
  return getBreeds(country, species).some((breed) => breed.key === key);
}

/** Whether a breed key means "no particular breed" in any country. */
export function isMixedBreed(key: string): boolean {
  return Object.values(catalog.breeds).some((bySpecies) =>
    Object.values(bySpecies).some((breeds) => breeds.mixed === key),
  );
}
