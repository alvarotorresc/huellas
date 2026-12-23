import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { GeocodingSuggestion } from '@huellas/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createReportsApp, newPerson } from '../common/testing/reports-app.js';
import type { ReportsApp } from '../common/testing/reports-app.js';
import { completion, publishedReport } from '../common/testing/reports-fixtures.js';
import { CartoCiudadGeocoder } from './geocoder.js';

const portal = {
  id: '1',
  type: 'portal',
  address: 'CALLE SIERPES 10, Sevilla',
  muni: 'Sevilla',
  poblacion: 'Sevilla',
  lat: 37.392,
  lng: -5.994,
};
// Streets and towns come without coordinates.
const street = {
  id: '2',
  type: 'callejero',
  address: 'CALLE BETIS, Sevilla',
  muni: 'Sevilla',
  poblacion: 'Barrio 3000',
  lat: 0,
  lng: 0,
};
const lost = { ...street, id: '3', address: 'SIN COORDENADAS' };

type Behaviour = 'answers' | 'fails' | 'garbage' | 'hangs';
let behaviour: Behaviour = 'answers';
let requests: URL[] = [];

function answerTo(url: URL): unknown {
  if (url.pathname === '/candidates') return [portal, street, lost];
  if (url.pathname === '/reverseGeocode') return { muni: 'Sevilla', poblacion: 'Sevilla' };
  return url.searchParams.get('id') === '2' ? { ...street, lat: 37.385, lng: -6.002 } : lost;
}

const server = createServer((request, response) => {
  const url = new URL(request.url!, 'http://geocoder.test');
  requests.push(url);
  if (behaviour === 'hangs') return;
  response.writeHead(behaviour === 'fails' ? 502 : 200, { 'content-type': 'application/json' });
  if (behaviour === 'garbage') response.end('<html>');
  else response.end(JSON.stringify(answerTo(url)));
});

let harness: ReportsApp;
let address: string;

beforeAll(async () => {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  address = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  harness = await createReportsApp({ env: { GEOCODING_URL: address } });
});
beforeEach(() => {
  behaviour = 'answers';
  requests = [];
});
afterAll(async () => {
  await harness.close();
  server.closeAllConnections();
  server.close();
});

const search = (q: string) =>
  harness.client().get(`/api/v1/geocoding/suggestions?q=${encodeURIComponent(q)}`);
const errorOf = (response: { body: unknown }) =>
  (response.body as { error: { code: string } }).error;

describe('GET /geocoding/suggestions', () => {
  it('should answer places with coordinates and a neighbourhood free of numbers', async () => {
    const response = await search('calle sierpes').expect(200);

    expect((response.body as { data: GeocodingSuggestion[] }).data).toEqual([
      { label: portal.address, areaLabel: 'Sevilla', lat: 37.392, lng: -5.994 },
      { label: street.address, areaLabel: 'Sevilla', lat: 37.385, lng: -6.002 },
    ]);
    expect(requests[0]!.pathname).toBe('/candidates');
    expect(requests[0]!.searchParams.get('q')).toBe('calle sierpes');
    expect(harness.logs.join('')).not.toContain('sierpes');
  });

  it('should ask the service once for the same question', async () => {
    await search('Plaza Mayor').expect(200);
    const asked = requests.length;

    await search('plaza   mayor').expect(200);

    expect(requests).toHaveLength(asked);
  });

  it.each(['fails', 'garbage'] as const)(
    'should answer that the search is unavailable when it %s',
    async (kind) => {
      behaviour = kind;

      const response = await search(`una calle que ${kind}`).expect(503);

      expect(errorOf(response).code).toBe('GEOCODING_UNAVAILABLE');
      expect(JSON.stringify(response.body)).not.toContain('calle que');
    },
  );

  it('should not remember a failure', async () => {
    behaviour = 'fails';
    await search('calle real').expect(503);
    behaviour = 'answers';

    await search('calle real').expect(200);
  });

  it('should ask for three letters at least', async () => {
    await search('ab').expect(400);

    expect(requests).toEqual([]);
  });
});

describe('CartoCiudadGeocoder', () => {
  it('should give up on a service that does not answer', async () => {
    behaviour = 'hangs';
    const geocoder = new CartoCiudadGeocoder(address, { timeoutMs: 50 });

    await expect(geocoder.suggest('calle larga')).rejects.toMatchObject({
      code: 'GEOCODING_UNAVAILABLE',
    });
  });

  it('should forget the oldest answers once full and old ones once expired', async () => {
    const geocoder = new CartoCiudadGeocoder(address, { maxEntries: 1 });
    await geocoder.suggest('primera');
    await geocoder.suggest('segunda');
    requests = [];
    await geocoder.suggest('segunda');
    expect(requests).toEqual([]);
    await geocoder.suggest('primera');
    expect(requests.length).toBeGreaterThan(0);

    const expiring = new CartoCiudadGeocoder(address, { ttlMs: 0 });
    await expiring.suggest('tercera');
    requests = [];
    await expiring.suggest('tercera');
    expect(requests.length).toBeGreaterThan(0);
  });
});

describe('a loss placed with the location of the phone', () => {
  it('should be named after the town of its published zone, never of the exact place', async () => {
    const person = await newPerson(harness);

    const report = await publishedReport(person, { areaLabel: null });

    expect(report.areaLabel).toBe('Sevilla');
    const asked = requests.find((url) => url.pathname === '/reverseGeocode')!;
    expect(Number(asked.searchParams.get('lat'))).not.toBe(completion().location.lat);
  });

  it('should be published all the same when the town cannot be told', async () => {
    behaviour = 'fails';
    const person = await newPerson(harness);

    const report = await publishedReport(person, { areaLabel: null });

    expect(report.areaLabel).toBeNull();
    expect(report.status).toBe('OPEN');
  });

  it('should keep the name it was given without asking', async () => {
    const person = await newPerson(harness);

    const report = await publishedReport(person);

    expect(report.areaLabel).toBe('Triana, Sevilla');
    expect(requests.some((url) => url.pathname === '/reverseGeocode')).toBe(false);
  });

  it('should leave the profile born with it with its photo', async () => {
    const person = await newPerson(harness);

    const report = await publishedReport(person);

    const photos = await harness.prisma.photo.findMany({ where: { animalId: report.animalId } });
    expect(photos).toHaveLength(report.photos.length);
    expect(photos.length).toBeGreaterThan(0);
  });
});
