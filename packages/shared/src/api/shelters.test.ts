import { describe, expect, it } from 'vitest';
import {
  adoptionInterestSchema,
  createShelterAnimalSchema,
  updateShelterAnimalSchema,
} from './adoption.js';
import { shelterSightingDataSchema, shelterSightingsQuerySchema } from './shelter-sightings.js';
import { adminReasonSchema, updateShelterSchema, verificationRequestSchema } from './shelters.js';

const at = { lat: 41.6, lng: -0.87 };
const found = {
  species: 'DOG',
  location: { ...at, source: 'DEVICE' },
  occurredAt: '2026-12-01T10:00:00Z',
};

describe('what a shelter sends', () => {
  it('should ask everything of a verification at once', () => {
    const request = {
      organisationName: 'Refugio Ribera',
      organisationKind: 'SANCTUARY',
      address: 'Camino de la Ribera 4',
      location: at,
      contactEmail: 'Hola@Ribera.example',
    };

    expect(verificationRequestSchema.parse(request).contactEmail).toBe('hola@ribera.example');
    expect(verificationRequestSchema.safeParse({ ...request, address: '' }).success).toBe(false);
    expect(
      verificationRequestSchema.safeParse({ ...request, website: 'javascript:alert(1)' }).success,
    ).toBe(false);
  });

  it('should want a reason for turning somebody down', () => {
    for (const body of [{}, { reason: '   ' }]) {
      const [issue] = adminReasonSchema.safeParse(body).error!.issues;
      expect(issue).toMatchObject({ params: { errorCode: 'REASON_REQUIRED' } });
    }
    expect(adminReasonSchema.parse({ reason: ' Sold ' })).toEqual({ reason: 'Sold' });
  });

  it('should empty what a shelter leaves blank', () => {
    expect(updateShelterSchema.parse({ openingHours: ' ', description: 'Dogs' })).toEqual({
      openingHours: null,
      description: 'Dogs',
    });
  });

  it('should ask no contact for an animal it took in, and check its description', () => {
    expect(shelterSightingDataSchema.safeParse(found).success).toBe(true);
    for (const wrong of [
      { contact: { phone: '+34600000000' } },
      { collarColor: 'RED' },
      { noMarksSeen: true, marks: ['LIMPS'] },
    ]) {
      expect(shelterSightingDataSchema.safeParse({ ...found, ...wrong }).success).toBe(false);
    }
    expect(shelterSightingsQuerySchema.parse({})).toEqual({ withMatches: false });
    expect(shelterSightingsQuerySchema.parse({ withMatches: 'true' })).toEqual({
      withMatches: true,
    });
  });

  it('should have nowhere to put a price on an animal', () => {
    expect(createShelterAnimalSchema.safeParse({ animal: { species: 'CAT' } }).success).toBe(true);
    expect(
      createShelterAnimalSchema.safeParse({ animal: { species: 'CAT', price: 50 } }).success,
    ).toBe(false);
    expect(updateShelterAnimalSchema.safeParse({ fee: 30 }).success).toBe(false);
  });

  it('should keep contacts out of what an adoption page says', () => {
    const result = updateShelterAnimalSchema.safeParse({ temperament: 'Write to a@b.example' });

    expect(result.error!.issues[0]).toMatchObject({ params: { errorCode: 'CONTACT_IN_TEXT' } });
    expect(adoptionInterestSchema.parse({ name: 'Ana', email: 'Ana@Example.test' }).email).toBe(
      'ana@example.test',
    );
  });
});
