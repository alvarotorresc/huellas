// An animal held at the shelter says in which town it is, like any other sighting.
// The address of the shelter is asked about by the published zone only.
import { randomUUID } from 'node:crypto';
import { publicPoint } from '@huellas/shared';
import type { LatLng, ShelterSighting } from '@huellas/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GEOCODER } from '../../src/public/geocoder.js';
import type { Geocoder } from '../../src/public/geocoder.js';
import { createWorld, dataOf, hoursAgo } from '../journeys/world.js';
import type { Person, World } from '../journeys/world.js';
import { administrator, foundShelter, REFUGE } from './kit.js';

const asked: LatLng[] = [];
const geocoder: Geocoder = {
  suggest: () => Promise.resolve([]),
  areaAt: (point) => {
    asked.push(point);
    return Promise.resolve('Delicias');
  },
};

let world: World;
let founder: Person;
let shelterId: string;

beforeAll(async () => {
  world = await createWorld('intake_area', [[GEOCODER, geocoder]]);
  const admin = await administrator(world);
  founder = await world.person('founder').signUp();
  ({ shelterId } = await foundShelter(world, admin, founder));
});
afterAll(async () => {
  await world.close();
});

const intake = async (extra: object = {}) =>
  dataOf<ShelterSighting>(
    await founder
      .post(`/shelters/${shelterId}/sightings`)
      .set('Idempotency-Key', randomUUID())
      .field(
        'data',
        JSON.stringify({
          species: 'DOG',
          location: { ...REFUGE, source: 'ADDRESS' },
          occurredAt: hoursAgo(1),
          ...extra,
        }),
      )
      .expect(201),
  );

describe('the area of an intake', () => {
  it('should be named from the published zone when the shelter gives none', async () => {
    const { areaLabel } = await intake();

    expect(areaLabel).toBe('Delicias');
    expect(asked.at(-1)).toEqual(publicPoint(REFUGE));
  });

  it('should be the one of the place that was searched, when there is one', async () => {
    const before = asked.length;

    const { areaLabel } = await intake({ areaLabel: 'La Almozara' });

    expect(areaLabel).toBe('La Almozara');
    expect(asked).toHaveLength(before);
  });
});
