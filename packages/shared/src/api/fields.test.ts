import { describe, expect, it } from 'vitest';
import { latLng, publicText } from './fields.js';

describe('publicText', () => {
  it('should trim and accept a description', () => {
    expect(publicText(100).parse('  Lleva un collar rojo.  ')).toBe('Lleva un collar rojo.');
  });

  it.each(['Llámame al 612 345 678', 'Escribe a ana@example.org', 'Fotos en www.example.org'])(
    'should reject "%s" and say which error it is',
    (text) => {
      const result = publicText(100).safeParse(text);

      expect(result.error?.issues).toMatchObject([{ params: { errorCode: 'CONTACT_IN_TEXT' } }]);
    },
  );

  it('should reject a text that is too long', () => {
    expect(publicText(5).safeParse('collar').success).toBe(false);
  });
});

describe('latLng', () => {
  it('should accept a point of the globe', () => {
    expect(latLng.parse({ lat: 37.38, lng: -5.99 })).toEqual({ lat: 37.38, lng: -5.99 });
  });

  it.each([
    { lat: 91, lng: 0 },
    { lat: 0, lng: 181 },
    { lat: 0, lng: 0, altitude: 3 },
  ])('should reject %o', (value) => {
    expect(latLng.safeParse(value).success).toBe(false);
  });
});
