import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { storedKeys } from '../animals/testing/fake-photos.js';
import { MATCHING_PORT } from '../common/ports/matching.port.js';
import type { MatchingPort } from '../common/ports/matching.port.js';
import {
  createReport,
  createUser,
  createWorld,
  created,
  errorOf,
  LIKE_TOBY,
  seenDog,
  somewhere,
  Visitor,
} from './testing/world.js';
import { SightingTokens } from './sighting-tokens.js';
import type { World } from './testing/world.js';

let world: World;

beforeAll(async () => {
  world = await createWorld('privacy');
});
afterAll(async () => {
  await world.close();
});

const visitor = (userId?: string) => new Visitor(world, userId);

const EMAIL = `sentinel-${randomUUID()}@example.test`;
const PHONE = '+34699887766';
const CONTACT = { email: EMAIL, phone: PHONE };

const carriesContact = (value: unknown) => {
  const text = JSON.stringify(value);
  return text.includes(EMAIL) || text.includes('699887766');
};

describe('the contact of whoever reports', () => {
  it('should never reach a log, an error or anybody else', async () => {
    const home = somewhere();
    await createReport(world, home);
    const somebody = visitor();
    const data = seenDog(home, { ...LIKE_TOBY, contact: CONTACT });

    const answers = [
      await somebody.publish(seenDog(home, { contact: { email: `${EMAIL} no` } })),
      await somebody.publish(seenDog(home, { contact: { phone: `${PHONE} no` } })),
      await somebody.publish(seenDog(home, { contact: CONTACT, comment: EMAIL })),
      await somebody.publish(seenDog({ lat: 48.85, lng: 2.35 }, { contact: CONTACT })),
    ];
    const published = await somebody.publish(data);
    const { sighting, candidates } = created(published);
    answers.push(
      await visitor().send('get', `/sightings/${sighting.id}`),
      await visitor().send('post', '/sightings/magic-link').send({ email: EMAIL }),
    );

    expect(answers.map((response) => response.status)).toEqual([400, 400, 400, 409, 404, 400]);
    expect(answers.filter((response) => carriesContact(response.body))).toEqual([]);
    expect(candidates).not.toEqual([]);
    expect(carriesContact(candidates)).toBe(false);
    // Only its author reads it back.
    expect(sighting.contact).toEqual(CONTACT);
    expect(carriesContact(world.logs)).toBe(false);
    const queued = await world.prisma.notification.findMany({ where: { entityId: sighting.id } });
    expect(carriesContact(queued)).toBe(false);
  });

  it('should survive a failure halfway without leaking or leaving anything', async () => {
    const somebody = visitor();
    const key = randomUUID();
    const at = somewhere();
    const data = seenDog(at, { contact: CONTACT });
    const files = storedKeys().size;
    const matching = world.app.get<MatchingPort>(MATCHING_PORT);
    vi.spyOn(matching, 'onSighting').mockRejectedValueOnce(new Error('out of service'));

    const failed = await somebody.publish(data, { key, photo: 'image one' });

    expect([failed.status, errorOf(failed).code]).toEqual([500, 'INTERNAL_ERROR']);
    expect(carriesContact(failed.body)).toBe(false);
    expect(carriesContact(world.logs)).toBe(false);
    expect(await world.prisma.sighting.count({ where: { exactLat: at.lat } })).toBe(0);
    expect(storedKeys().size).toBe(files);

    // The same request, sent again, goes through once.
    const retried = await somebody.publish(data, { key, photo: 'image one' });
    expect(retried.status).toBe(201);
    expect(await world.prisma.sighting.count({ where: { exactLat: at.lat } })).toBe(1);
    expect(storedKeys().size).toBe(files + 1);
  });
});

describe('what only the author reads', () => {
  it('should not be kept by any cache, whichever way they prove who they are', async () => {
    const somebody = visitor();
    const published = await somebody.publish(
      seenDog(somewhere(), { contact: { email: `cache-${randomUUID()}@example.test` } }),
    );
    const { sighting, sightingToken } = created(published);
    const path = `/sightings/${sighting.id}`;
    const mine = (method: 'get' | 'post' | 'patch' | 'put' | 'delete', suffix = '') =>
      somebody.send(method, `${path}${suffix}`).set('X-Sighting-Token', sightingToken);
    const link = await world.prisma.magicLink.findFirstOrThrow({
      where: { sightingId: sighting.id },
    });
    const userId = await createUser(world);

    const answers = [
      published,
      await mine('get'),
      await mine('patch').send({ comment: 'Cojea' }),
      await mine('put', '/photo').attach('photo', Buffer.from('image'), 'photo.jpg'),
      await mine('delete', '/photo'),
      await mine('post', '/links').send({ reportCodes: [] }),
      await mine('post', '/close'),
      await somebody.send('post', '/auth/sighting-link/exchange').send({
        token: world.app.get(SightingTokens).link(link.id),
      }),
      await visitor(userId).send('get', '/me/sightings'),
    ];

    expect(answers.map((response) => response.headers['cache-control'])).toEqual(
      Array(answers.length).fill('no-store'),
    );
  });
});

describe('an account', () => {
  it('should publish ten sightings a day', async () => {
    const somebody = visitor(await createUser(world));
    const statuses: number[] = [];

    for (let attempt = 0; attempt < 11; attempt += 1) {
      statuses.push((await somebody.publish(seenDog(somewhere()))).status);
    }

    expect(statuses).toEqual([...Array<number>(10).fill(201), 429]);
  });
});
