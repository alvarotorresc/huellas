import { describe, expect, it } from 'vitest';
import {
  createSightingSchema,
  createSightingUploadSchema,
  updateSightingSchema,
} from './sightings.js';

const seen = {
  species: 'DOG',
  inCustody: false,
  location: { lat: 37.38, lng: -5.99, source: 'DEVICE' },
  occurredAt: '2026-12-20T18:30:00Z',
};
const held = {
  ...seen,
  inCustody: true,
  currentLocation: 'HOME',
  contact: { email: 'javi@example.org' },
};

const codesOf = (value: object) =>
  createSightingSchema
    .safeParse(value)
    .error?.issues.map((issue) =>
      issue.code === 'custom'
        ? ((issue.params?.errorCode as string | undefined) ?? issue.path.join('.'))
        : issue.code,
    );

describe('createSightingSchema', () => {
  it('should ask only for species, place and moment of an animal merely seen', () => {
    expect(createSightingSchema.safeParse(seen).success).toBe(true);
    expect(createSightingSchema.safeParse(held).success).toBe(true);
  });

  it('should require the contact of whoever has the animal, with its own code', () => {
    expect(codesOf({ ...held, contact: undefined })).toEqual(['CONTACT_REQUIRED']);
    expect(codesOf({ ...seen, contact: {} })).toEqual(['CONTACT_REQUIRED']);
  });

  it.each([
    [{ ...held, currentLocation: undefined }, 'currentLocation'],
    [{ ...seen, currentLocation: 'VET' }, 'currentLocation'],
    [{ ...seen, noMarksSeen: true, marks: ['LIMPS'] }, 'noMarksSeen'],
    [{ ...seen, breedKey: 'siames' }, 'breedKey'],
    [{ ...seen, comment: 'Escribe a javi@example.org' }, 'CONTACT_IN_TEXT'],
  ])('should reject %o', (value, problem) => {
    expect(codesOf(value)).toEqual([problem]);
  });

  it('should refuse a name, which only the owner knows', () => {
    expect(createSightingSchema.safeParse({ ...seen, name: 'Toby' }).success).toBe(false);
  });

  it('should travel as JSON next to the photo', () => {
    const upload = createSightingUploadSchema.parse({ data: JSON.stringify(seen) });

    expect(upload.data.species).toBe('DOG');
  });
});

describe('updateSightingSchema', () => {
  it('should accept any part and nothing else', () => {
    expect(updateSightingSchema.parse({ comment: '' })).toEqual({ comment: null });
    expect(updateSightingSchema.safeParse({ captcha: 'x' }).success).toBe(false);
  });
});
