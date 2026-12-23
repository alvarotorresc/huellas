import { describe, expect, it } from 'vitest';
import {
  CLOSE_REASONS,
  COAT_LENGTHS,
  COLLAR_COLORS,
  COLLAR_STATUSES,
  COLORS,
  COMPLAINT_REASONS,
  CURRENT_LOCATIONS,
  MARKS,
  SEXES,
  SHELTER_KINDS,
  SIZES,
  SPECIES,
} from '../domain/enums.js';
import { CATALOG_TEXTS } from '../i18n/index.js';
import { catalog, getBreeds, isMixedBreed, isValidBreed, limits } from './catalogs.js';

const texts = CATALOG_TEXTS.es;

describe('catalogue texts', () => {
  it.each([
    ['species', SPECIES, texts.species],
    ['sizes', SIZES, texts.sizes.values],
    ['dog size help', SIZES, texts.sizes.help.DOG],
    ['cat size help', SIZES, texts.sizes.help.CAT],
    ['sexes', SEXES, texts.sexes.values],
    ['colors', COLORS, texts.colors.values],
    ['collar colors', COLLAR_COLORS, texts.collarColors.values],
    ['coat lengths', COAT_LENGTHS, texts.coatLengths.values],
    ['collar', COLLAR_STATUSES, texts.collar.values],
    ['marks', MARKS, texts.marks.values],
    ['current locations', CURRENT_LOCATIONS, texts.currentLocations],
    ['close reasons', CLOSE_REASONS, texts.closeReasons],
    ['shelter kinds', SHELTER_KINDS, texts.shelterKinds],
    [
      'adoption statuses',
      ['ADOPTION_AVAILABLE', 'ADOPTION_RESERVED', 'ADOPTED'],
      texts.adoptionStatuses,
    ],
    ['complaint reasons', COMPLAINT_REASONS, texts.complaintReasons],
  ] as const)('should label exactly the values of %s', (_name, keys, labels) => {
    expect(Object.keys(labels).sort()).toEqual([...keys].sort());
    expect(Object.values(labels).every((label) => label.length > 0)).toBe(true);
  });

  it.each(SPECIES)('should label every breed of %s, and nothing else', (species) => {
    const keys = getBreeds('ES', species).map(({ key }) => key);
    expect(Object.keys(texts.breeds[species]).sort()).toEqual([...keys].sort());
  });
});

describe('colour and mark rules', () => {
  it('should only refer to known values', () => {
    const colors = [
      ...catalog.colors.similarPairs.flat(),
      ...catalog.colors.patterns,
      catalog.colors.wildcard,
    ];
    const marks = Object.entries(catalog.marks.implies).flat();

    expect(colors.every((color) => (COLORS as readonly string[]).includes(color))).toBe(true);
    expect(marks.every((mark) => (MARKS as readonly string[]).includes(mark))).toBe(true);
  });
});

describe('getBreeds', () => {
  it.each([
    ['DOG', 'mixed', 36],
    ['CAT', 'european_shorthair', 10],
  ] as const)('should list %s breeds with "%s" first', (species, mixed, length) => {
    const breeds = getBreeds('ES', species);

    expect(breeds).toHaveLength(length);
    expect(breeds[0]).toEqual({ key: mixed, mixed: true });
    expect(breeds.filter((breed) => breed.mixed)).toHaveLength(1);
    expect(new Set(breeds.map(({ key }) => key)).size).toBe(length);
  });

  it('should return nothing for a country without a catalogue', () => {
    expect(getBreeds('FR', 'DOG')).toEqual([]);
  });
});

describe('isValidBreed', () => {
  it('should accept a breed of that species only', () => {
    expect(isValidBreed('ES', 'DOG', 'beagle')).toBe(true);
    expect(isValidBreed('ES', 'CAT', 'beagle')).toBe(false);
    expect(isValidBreed('FR', 'DOG', 'beagle')).toBe(false);
    expect(isValidBreed('ES', 'DOG', 'unknown')).toBe(false);
  });
});

describe('isMixedBreed', () => {
  it('should recognise the mixed breed of each species', () => {
    expect(isMixedBreed('mixed')).toBe(true);
    expect(isMixedBreed('european_shorthair')).toBe(true);
    expect(isMixedBreed('beagle')).toBe(false);
  });
});

describe('limits', () => {
  it('should carry the agreed product limits', () => {
    expect(limits).toEqual({
      photosPerAnimal: 3,
      photosPerReport: 3,
      photosPerSighting: 1,
      alertZonesPerUser: 3,
      alertZoneRadiusMeters: { min: 500, max: 10000 },
      acceptedMatchesPerDay: 5,
    });
  });
});
