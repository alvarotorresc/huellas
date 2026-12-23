import { describe, expect, it } from 'vitest';
import {
  animalDescription,
  chipNumber,
  createAnimalSchema,
  updateAnimalSchema,
} from './animals.js';
import { photoUpdateSchema, photoUploadSchema } from './photos.js';

const blank = {
  species: 'DOG' as const,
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
};

describe('chipNumber', () => {
  it('should join a number written in groups', () => {
    expect(chipNumber.parse('941 000-000.000 001')).toBe('941000000000001');
  });

  it.each(['12345678', '1234567890123456', '94100000000000!'])('should reject "%s"', (value) => {
    expect(chipNumber.safeParse(value).success).toBe(false);
  });
});

describe('createAnimalSchema', () => {
  it('should ask only for the species', () => {
    expect(createAnimalSchema.parse({ species: 'CAT' })).toEqual({ species: 'CAT' });
    expect(createAnimalSchema.safeParse({ name: 'Toby' }).success).toBe(false);
  });

  it('should store an empty name as unknown', () => {
    expect(createAnimalSchema.parse({ species: 'DOG', name: '  ' }).name).toBeNull();
  });

  it.each([
    { species: 'BIRD' },
    { species: 'DOG', colors: ['BLACK', 'BLACK'] },
    { species: 'DOG', colors: ['BLACK', 'WHITE', 'GREY', 'TAN'] },
    { species: 'DOG', marks: ['LIMPS', 'LIMPS'] },
    { species: 'DOG', marksNote: 'Llámame al 612 345 678' },
    { species: 'DOG', status: 'LOST' },
  ])('should reject %o', (value) => {
    expect(createAnimalSchema.safeParse(value).success).toBe(false);
  });
});

describe('updateAnimalSchema', () => {
  it('should accept any part and nothing else', () => {
    expect(updateAnimalSchema.parse({})).toEqual({});
    expect(updateAnimalSchema.safeParse({ shelterId: 'x' }).success).toBe(false);
  });
});

describe('animalDescription', () => {
  it('should accept a collar with its colour and a breed of the species', () => {
    const toby = { ...blank, collar: 'YES', collarColor: 'OTHER', breedKey: 'beagle' };

    expect(animalDescription.safeParse(toby).success).toBe(true);
  });

  it.each([
    ['a breed of the other species', { breedKey: 'siames' }, 'breedKey'],
    ['a colour without a collar', { collar: 'NO', collarColor: 'BLACK' }, 'collarColor'],
  ])('should reject %s', (_case, fields, path) => {
    const result = animalDescription.safeParse({ ...blank, ...fields });

    expect(result.error?.issues.map((issue) => issue.path.join('.'))).toEqual([path]);
  });
});

describe('photo schemas', () => {
  it('should centre the face unless the upload says where it is', () => {
    expect(photoUploadSchema.parse({})).toEqual({ focalX: 0.5, focalY: 0.5 });
    expect(photoUploadSchema.parse({ focalX: '0.2', focalY: '1' })).toEqual({
      focalX: 0.2,
      focalY: 1,
    });
    expect(photoUploadSchema.safeParse({ focalX: '2' }).success).toBe(false);
  });

  it('should keep positions within the three photos', () => {
    expect(photoUpdateSchema.parse({ position: 3 })).toEqual({ position: 3 });
    expect(photoUpdateSchema.safeParse({ position: 4 }).success).toBe(false);
  });
});
