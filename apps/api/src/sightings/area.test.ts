// A place marked on the map or given by the phone comes without a name, and the owner
// has to read where the animal was seen. Only the published zone is asked about.
import { publicPoint, SIGHTING_TOKEN_HEADER } from '@levy/shared';
import type { AuthorSighting, LatLng } from '@levy/shared';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { GEOCODER } from '../public/geocoder.js';
import type { Geocoder } from '../public/geocoder.js';
import { createWorld, created, north, seenDog, somewhere, Visitor } from './testing/world.js';
import type { World } from './testing/world.js';

let asked: LatLng[] = [];
let answer: string | null = 'Belbimbre';
const geocoder: Geocoder = {
  suggest: () => Promise.resolve([]),
  areaAt: (point) => {
    asked.push(point);
    return Promise.resolve(answer);
  },
};

let world: World;

beforeAll(async () => {
  world = await createWorld('area', [[GEOCODER, geocoder]]);
});
afterAll(async () => {
  await world.close();
});
beforeEach(() => {
  asked = [];
  answer = 'Belbimbre';
});

describe('the area of a sighting', () => {
  it('should be named from the published zone when nobody gives one', async () => {
    const at = somewhere();

    const { sighting } = created(await new Visitor(world).publish(seenDog(at)));

    expect(sighting.areaLabel).toBe('Belbimbre');
    expect(asked).toEqual([publicPoint(at)]);
  });

  it('should be the one of the place that was searched, when there is one', async () => {
    const data = seenDog(somewhere(), { areaLabel: 'Triana' });

    const { sighting } = created(await new Visitor(world).publish(data));

    expect(sighting.areaLabel).toBe('Triana');
    expect(asked).toEqual([]);
  });

  it('should publish without one when it cannot be told', async () => {
    answer = null;

    const response = await new Visitor(world).publish(seenDog(somewhere()));

    expect(response.status).toBe(201);
    expect(created(response).sighting.areaLabel).toBeNull();
  });

  it('should not be asked again when the same request is repeated', async () => {
    const visitor = new Visitor(world);
    const [data, key] = [seenDog(somewhere()), randomUUID()];

    await visitor.publish(data, { key });
    const { sighting } = created(await visitor.publish(data, { key }));

    expect(sighting.areaLabel).toBe('Belbimbre');
    expect(asked).toHaveLength(1);
  });
});

describe('the area of a sighting that is corrected', () => {
  async function published() {
    const visitor = new Visitor(world);
    const at = somewhere();
    const data = seenDog(at, { areaLabel: 'Triana' });
    const { sighting, sightingToken } = created(await visitor.publish(data));
    const edit = async (changes: object) => {
      const response = await visitor
        .send('patch', `/sightings/${sighting.id}`)
        .set(SIGHTING_TOKEN_HEADER, sightingToken)
        .send(changes);
      expect(response.status).toBe(200);
      return (response.body as { data: AuthorSighting }).data;
    };
    return { at, edit };
  }

  it('should be the one of the new place', async () => {
    const { at, edit } = await published();
    const there = north(3000, at);

    const { areaLabel } = await edit({ location: { ...there, source: 'ADDRESS' } });

    expect(areaLabel).toBe('Belbimbre');
    expect(asked).toEqual([publicPoint(there)]);
  });

  it('should stay as it was when the place does not change', async () => {
    const { at, edit } = await published();

    const { areaLabel } = await edit({ location: { ...at, source: 'DEVICE' }, comment: 'Cojea' });

    expect(areaLabel).toBe('Triana');
    expect(asked).toEqual([]);
  });
});
