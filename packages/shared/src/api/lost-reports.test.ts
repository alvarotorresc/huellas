import { describe, expect, it } from 'vitest';
import { areaLabel, jsonField, phoneNumber } from './fields.js';
import {
  closeLostReportSchema,
  createLostReportSchema,
  updateLostReportSchema,
} from './lost-reports.js';

const id = '0192f3a1-7b1c-7abc-8def-123456789012';

describe('createLostReportSchema', () => {
  it('should take a profile or the description of one', () => {
    expect(createLostReportSchema.parse({ animalId: id })).toEqual({ animalId: id });
    expect(createLostReportSchema.safeParse({ animal: { species: 'DOG' } }).success).toBe(true);
  });

  it.each([{}, { animalId: id, animal: { species: 'DOG' } }, { animalId: id, ownerUserId: id }])(
    'should reject %o',
    (body) => {
      expect(createLostReportSchema.safeParse(body).success).toBe(false);
    },
  );
});

describe('updateLostReportSchema', () => {
  it('should accept the place, the moment and any trait', () => {
    const changes = {
      size: 'SMALL',
      location: { lat: 37.38, lng: -5.99, source: 'ADDRESS' },
      lostAt: '2026-12-20T18:30:00+01:00',
      areaLabel: 'Triana',
    };

    expect(updateLostReportSchema.parse(changes)).toEqual(changes);
  });

  it.each([
    { status: 'CLOSED' },
    { exactLat: 37 },
    { location: { lat: 37.38, lng: -5.99 } },
    { lostAt: '20/12/2026' },
    { marksNote: 'Llama al 612 345 678' },
  ])('should reject %o', (changes) => {
    expect(updateLostReportSchema.safeParse(changes).success).toBe(false);
  });
});

describe('closeLostReportSchema', () => {
  it('should keep the resolving match for a found animal only', () => {
    expect(closeLostReportSchema.safeParse({ reason: 'FOUND', resolvingMatchId: id }).success).toBe(
      true,
    );
    expect(closeLostReportSchema.safeParse({ reason: 'OTHER', resolvingMatchId: id }).success).toBe(
      false,
    );
  });
});

describe('phoneNumber', () => {
  it('should join a number written in groups', () => {
    expect(phoneNumber.parse('+34 612-34.56 (78)')).toBe('+34612345678');
  });

  it.each(['612345678', '+0034612345678', '+34', '+34612345678901234', 'llámame'])(
    'should reject "%s"',
    (value) => {
      expect(phoneNumber.safeParse(value).success).toBe(false);
    },
  );
});

describe('areaLabel', () => {
  it('should name a neighbourhood and store an empty one as unknown', () => {
    expect(areaLabel.parse(' Triana, Sevilla ')).toBe('Triana, Sevilla');
    expect(areaLabel.parse('')).toBeNull();
  });

  it.each(['Calle Betis 12', '41010 Sevilla', 'Triana, ana@example.org'])(
    'should reject "%s"',
    (value) => {
      expect(areaLabel.safeParse(value).success).toBe(false);
    },
  );
});

describe('jsonField', () => {
  it('should read JSON and refuse anything else', () => {
    const field = jsonField(closeLostReportSchema);

    expect(field.parse('{"reason":"OTHER"}')).toEqual({ reason: 'OTHER' });
    expect(field.safeParse('{reason').success).toBe(false);
    expect(field.safeParse('{"reason":"LOST"}').success).toBe(false);
  });
});
