// Past a few urgent messages a day about one report, the rest of each hour leave
// as one. Whoever opens that hour must not be able to take it away afterwards.
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CAPTCHA_CONFIG } from '../../src/captcha/captcha.service.js';
import { createWorld, dataOf, hoursAgo, minutesFromNow, picture } from '../journeys/world.js';
import type { Person, World } from '../journeys/world.js';
import { ALL_DOG, lose } from '../shelters/kit.js';

let world: World;

beforeAll(async () => {
  const cheap = { minCounter: 1, maxCounter: 20, ttlSeconds: 600 };
  world = await createWorld('limits_urgent', [[CAPTCHA_CONFIG, cheap]]);
});
afterAll(async () => {
  await world.close();
});

const person = (name: string) => world.person(`${name}-${randomUUID().slice(0, 6)}`);

/** Each story in a city of its own, where only its sightings can be suggested. */
const ZARAGOZA = { lat: 41.6111, lng: -0.8773 };
const VALENCIA = { lat: 39.4702, lng: -0.3768 };
const SEVILLA = { lat: 37.3845, lng: -5.9732 };
type Place = typeof ZARAGOZA;

async function publish(finder: Person, place: Place) {
  const response = await finder.report(
    {
      species: 'DOG',
      inCustody: false,
      location: { ...place, source: 'DEVICE' },
      occurredAt: hoursAgo(2),
      colors: ['BROWN'],
      size: 'MEDIUM',
      coatLength: 'SHORT',
      collar: 'NO',
      contact: { email: finder.email },
    },
    await picture(),
  );
  expect(response.status).toBe(201);
  return dataOf<{ sighting: { id: string } }>(response).sighting.id;
}

/** An owner who has already had the urgent messages that leave at once. */
async function flooded(place: Place) {
  const owner = await person('owner').signUp();
  const report = await lose(owner, { ...ALL_DOG, name: 'Toby' }, place);
  await world.deliver();
  const troll = await person('troll').signUp();
  for (let i = 0; i < 5; i += 1) await publish(troll, place);
  await world.deliver(minutesFromNow(3));
  return { owner, report, troll };
}

const nextHour = async (owner: Person) =>
  (await world.deliver(minutesFromNow(125))).filter((mail) => mail.to === owner.name);

const takeBack = (troll: Person, id: string) =>
  troll
    .patch(`/sightings/${id}`)
    .send({ occurredAt: hoursAgo(200) })
    .expect(200);

describe('the urgent message of an hour', () => {
  it('still leaves when the sighting that opened it stops counting', async () => {
    const { owner, troll } = await flooded(ZARAGOZA);
    const head = await publish(troll, ZARAGOZA);
    const real = await publish(person('neighbour'), ZARAGOZA);
    await takeBack(troll, head);

    expect(await nextHour(owner)).toHaveLength(1);
    const sent = await world.prisma.notification.findMany({
      where: { entityId: { in: [head, real] }, critical: true, status: 'SENT' },
    });
    expect(sent.map((message) => message.entityId)).toEqual([real]);
  });

  it('says nothing once none of its sightings counts', async () => {
    const { owner, troll } = await flooded(VALENCIA);
    const head = await publish(troll, VALENCIA);
    await takeBack(troll, head);

    expect(await nextHour(owner)).toEqual([]);
  });

  it('says nothing about a report closed meanwhile', async () => {
    const { owner, report } = await flooded(SEVILLA);
    await publish(person('neighbour'), SEVILLA);
    await owner.post(`/lost-reports/${report.id}/close`).send({ reason: 'OTHER' }).expect(200);

    expect(await nextHour(owner)).toEqual([]);
  });
});
