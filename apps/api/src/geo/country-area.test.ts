import { afterAll, describe, expect, it } from 'vitest';
import { PostgisGeoQueries } from './postgis-geo-queries.js';
import { rolledBack, testClient } from './testing/database.js';

const prisma = testClient();
const queries = new PostgisGeoQueries();
afterAll(() => prisma.$disconnect());

async function countryOf(lat: number, lng: number): Promise<string | null> {
  let code: string | null = null;
  await rolledBack(prisma, async (tx) => {
    code = await queries.countryAt(tx, { lat, lng });
  });
  return code;
}

describe('countryAt', () => {
  it.each([
    ['Madrid', 40.4169, -3.7035],
    ['Barcelona', 41.387, 2.17],
    ['Palma', 39.5696, 2.6502],
    ['Formentera', 38.7057, 1.429],
    ['Las Palmas de Gran Canaria', 28.1235, -15.4363],
    ['Valverde, on El Hierro', 27.8095, -17.9156],
    ['La Graciosa', 29.233, -13.503],
    ['Ceuta', 35.889, -5.3167],
    ['Melilla', 35.2923, -2.9381],
    ['Llívia, surrounded by France', 42.4646, 1.9797],
  ])('should place %s in Spain', async (_place, lat, lng) => {
    expect(await countryOf(lat, lng)).toBe('ES');
  });

  describe('along the borders', () => {
    it.each([
      ['Tui, facing Portugal', 42.0467, -8.6444],
      ['Ayamonte, facing Portugal', 37.2099, -7.404],
      ['Badajoz', 38.8794, -6.9707],
      ['Irún, facing France', 43.3379, -1.789],
      ['Puigcerdà, facing France', 42.432, 1.9281],
      ['La Seu d’Urgell, facing Andorra', 42.3582, 1.4559],
      ['La Línea, facing Gibraltar', 36.1681, -5.3478],
    ])('should keep %s in Spain', async (_place, lat, lng) => {
      expect(await countryOf(lat, lng)).toBe('ES');
    });

    it.each([
      ['Valença, across the Miño', 42.0283, -8.644],
      ['Vila Real de Santo António, across the Guadiana', 37.1947, -7.4156],
      ['Elvas', 38.8815, -7.1628],
      ['Bragança', 41.8061, -6.7567],
      ['Hendaye', 43.3712, -1.7743],
      ['Saint-Jean-Pied-de-Port', 43.1636, -1.2369],
      ['Perpignan', 42.6887, 2.8948],
      ['Andorra la Vella', 42.5063, 1.5218],
      ['Sant Julià de Lòria', 42.4637, 1.4913],
      ['the main street of Gibraltar', 36.1408, -5.3536],
      ['Europa Point, in Gibraltar', 36.1105, -5.3455],
      ['Fnideq, next to Ceuta', 35.849, -5.357],
      ['Beni Ensar, next to Melilla', 35.2611, -2.9336],
    ])('should leave %s out', async (_place, lat, lng) => {
      expect(await countryOf(lat, lng)).toBeNull();
    });
  });

  describe('at sea', () => {
    it.each([
      ['a few metres off the beach of Málaga', 36.718, -4.4105],
      ['some 230 m off the beach of Valencia', 39.475, -0.32],
    ])('should still be Spain %s', async (_place, lat, lng) => {
      expect(await countryOf(lat, lng)).toBe('ES');
    });

    it.each([
      ['some 500 m off Valencia', 39.475, -0.317],
      ['3 km off Málaga', 36.67, -4.4105],
      ['between the mainland and the Balearic Islands', 39.3, 1.2],
      ['in the middle of the Strait', 35.95, -5.55],
    ])('should no longer be Spain %s', async (_place, lat, lng) => {
      expect(await countryOf(lat, lng)).toBeNull();
    });
  });

  it('should not place a point in a country that is not open', async () => {
    await rolledBack(prisma, async (tx) => {
      await tx.countryArea.update({ where: { code: 'ES' }, data: { active: false } });

      expect(await queries.countryAt(tx, { lat: 40.4169, lng: -3.7035 })).toBeNull();
    });
  });
});
