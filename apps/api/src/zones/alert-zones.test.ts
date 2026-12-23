import { randomUUID } from 'node:crypto';
import type { AlertZone } from '@huellas/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { dataOf, HOME } from '../common/testing/reports-fixtures.js';
import { createReportsApp, newPerson } from '../common/testing/reports-app.js';
import type { Person, ReportsApp } from '../common/testing/reports-app.js';

const zone = (changes: object = {}) => ({
  name: 'Home',
  location: HOME,
  radiusMeters: 2000,
  notifyReports: true,
  notifySightings: true,
  ...changes,
});

let harness: ReportsApp;

beforeAll(async () => {
  harness = await createReportsApp();
});
afterAll(() => harness.close());

const create = (person: Person, body: object = zone(), key: string = randomUUID()) =>
  person.as(person.client.post('/api/v1/alert-zones')).set('Idempotency-Key', key).send(body);
const list = async (person: Person) =>
  dataOf<AlertZone[]>(await person.as(person.client.get('/api/v1/alert-zones')).expect(200));
const errorCode = (response: { body: unknown }) =>
  (response.body as { error: { code: string } }).error.code;

describe('alert zones', () => {
  it('should keep up to three, and refuse a fourth', async () => {
    const person = await newPerson(harness);
    for (const name of ['Home', 'Work', 'Mum']) await create(person, zone({ name })).expect(201);

    const fourth = await create(person, zone({ name: 'Gym' })).expect(409);

    expect(errorCode(fourth)).toBe('ZONE_LIMIT_REACHED');
    expect((await list(person)).map(({ name }) => name)).toEqual(['Home', 'Work', 'Mum']);
  });

  it('should not give four to two requests that race', async () => {
    const person = await newPerson(harness);

    const answers = await Promise.all(
      ['a', 'b', 'c', 'd', 'e'].map((name) => create(person, zone({ name }))),
    );

    expect(answers.filter(({ status }) => status === 201)).toHaveLength(3);
    expect(await list(person)).toHaveLength(3);
  });

  it('should answer the same zone to a repeated request', async () => {
    const person = await newPerson(harness);
    const key = randomUUID();

    const first = dataOf<AlertZone>(await create(person, zone(), key).expect(201));
    const again = dataOf<AlertZone>(await create(person, zone(), key).expect(201));

    expect(again.id).toBe(first.id);
    expect(await list(person)).toHaveLength(1);
  });

  it.each([
    ['a radius under 500 m', { radiusMeters: 499 }],
    ['a radius over 10 km', { radiusMeters: 10_001 }],
    ['nothing to be told about', { notifyReports: false, notifySightings: false }],
    ['a name with an address', { name: 'Calle Betis 12' }],
    ['a name with a phone number', { name: 'Ana +34 600 000 000' }],
    ['a point that is not one', { location: { lat: 91, lng: 0 } }],
    ['a field of its own', { userId: randomUUID() }],
  ])('should refuse %s', async (_case, changes) => {
    const person = await newPerson(harness);

    await create(person, zone(changes)).expect(400);

    expect(await list(person)).toEqual([]);
  });

  it.each([500, 10_000])('should take a radius of %d m', async (radiusMeters) => {
    await create(await newPerson(harness), zone({ radiusMeters })).expect(201);
  });

  it('should change a zone and mute it', async () => {
    const person = await newPerson(harness);
    const made = dataOf<AlertZone>(await create(person).expect(201));
    const edit = (body: object) =>
      person.as(person.client.patch(`/api/v1/alert-zones/${made.id}`)).send(body);

    const changed = dataOf<AlertZone>(
      await edit({ status: 'MUTED', radiusMeters: 800, notifySightings: false }).expect(200),
    );

    expect(changed).toMatchObject({
      status: 'MUTED',
      radiusMeters: 800,
      notifySightings: false,
      notifyReports: true,
      location: HOME,
    });
    await edit({ notifyReports: false }).expect(400);
  });

  it('should show a zone to its owner only, to everybody else it does not exist', async () => {
    const owner = await newPerson(harness);
    const other = await newPerson(harness);
    const made = dataOf<AlertZone>(await create(owner).expect(201));
    const path = `/api/v1/alert-zones/${made.id}`;

    expect(await list(other)).toEqual([]);
    await other.as(other.client.patch(path)).send({ radiusMeters: 800 }).expect(404);
    await other.as(other.client.delete(path)).expect(404);
    await harness.client().get('/api/v1/alert-zones').expect(401);
    await harness.client().delete(path).expect(401);
    expect(await list(owner)).toEqual([made]);

    await owner.as(owner.client.delete(path)).expect(204);
    expect(await list(owner)).toEqual([]);
    await owner.as(owner.client.delete(path)).expect(404);
  });

  it('should never write where a zone is in the logs', async () => {
    const person = await newPerson(harness);

    await create(person, zone({ name: 'Secret place', location: { lat: 38.912345, lng: -6.3 } }));

    const written = harness.logs.join('');
    expect(written).not.toContain('38.912345');
    expect(written).not.toContain('Secret place');
  });
});
