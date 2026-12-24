import { describe, expect, it } from 'vitest';
import { PUBLIC_PAGE_TEXTS, WARNING_TEXTS } from '../i18n/index.js';
import {
  exploreQuerySchema,
  geocodingQuerySchema,
  mapQuerySchema,
  publicLostReportSchema,
} from './public.js';
import { WARNING_KEYS } from './warnings.js';

describe('exploreQuerySchema', () => {
  it('should read the values of a query string', () => {
    const query = exploreQuerySchema.parse({ lat: '37.38', lng: '-5.99', type: 'seen' });

    expect(query).toEqual({ lat: 37.38, lng: -5.99, radiusKm: 25, type: 'seen' });
  });

  it.each([
    { lng: '-5' },
    { lat: '91', lng: '0' },
    { lat: '37', lng: '-5', radiusKm: '900' },
    { lat: '37', lng: '-5', species: 'BIRD' },
    { lat: '37', lng: '-5', since: 'yesterday' },
  ])('should reject %o', (query) => {
    expect(exploreQuerySchema.safeParse(query).success).toBe(false);
  });
});

describe('mapQuerySchema', () => {
  it('should read the sides of the view', () => {
    expect(mapQuerySchema.parse({ bbox: '-6.1,37.3,-5.9,37.5' }).bbox).toEqual({
      west: -6.1,
      south: 37.3,
      east: -5.9,
      north: 37.5,
    });
  });

  it.each(['', '1,2,3', '1,2,3,4,5', '-5,37,-6,38', '-6,38,-5,37', '-6,,-5,38', 'a,b,c,d'])(
    'should reject "%s"',
    (bbox) => {
      expect(mapQuerySchema.safeParse({ bbox }).success).toBe(false);
    },
  );
});

describe('publicLostReportSchema', () => {
  it('should let a closed report say only that it closed', () => {
    const closed = { code: 'L-7K2QX', state: 'CLOSED_OTHER', name: 'Toby' };

    expect(publicLostReportSchema.safeParse(closed).success).toBe(true);
    expect(publicLostReportSchema.safeParse({ ...closed, areaLabel: 'Triana' }).success).toBe(
      false,
    );
  });
});

describe('geocodingQuerySchema', () => {
  it('should ask for three letters at least', () => {
    expect(geocodingQuerySchema.safeParse({ q: '  ab  ' }).success).toBe(false);
    expect(geocodingQuerySchema.parse({ q: ' Triana ' })).toEqual({ q: 'Triana' });
  });
});

describe('public texts', () => {
  it('should have a text for every warning', () => {
    expect(Object.keys(WARNING_TEXTS.es).sort()).toEqual([...WARNING_KEYS].sort());
  });

  it('should not claim that an animal is home when it was closed for another reason', () => {
    const { title, body } = PUBLIC_PAGE_TEXTS.es.closedOther;

    expect(`${title} ${body}`).not.toMatch(/casa|encontrad|aparecid|gracias/i);
  });
});
