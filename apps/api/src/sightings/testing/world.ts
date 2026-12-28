// The application with cheap captchas and photos kept in memory, on a database of its
// own, with invented people and reports and the requests the tests repeat. Not part of
// the build.
import { randomInt, randomUUID } from 'node:crypto';
import { ALPHABET } from '@levy/shared';
import type { CreatedSighting, LatLng } from '@levy/shared';
import { solveChallenge } from 'altcha-lib';
import { deriveKey } from 'altcha-lib/algorithms/sha';
import request from 'supertest';
import { vi } from 'vitest';
import { createTestApp } from '../../../test/app.js';
import type { TestApp } from '../../../test/app.js';
import { fakePhotos } from '../../animals/testing/fake-photos.js';
import { CAPTCHA_CONFIG, CaptchaService } from '../../captcha/captcha.service.js';
import { fakeSessions, TEST_USER_HEADER } from '../../common/testing/fake-sessions.js';
import { createIsolatedDatabase } from '../../crypto/testing/isolated-database.js';
import { PrismaService } from '../../database/prisma.service.js';
import type { Prisma } from '../../generated/prisma/client.js';

export interface World extends TestApp {
  prisma: PrismaService;
  close(): Promise<void>;
}

/** The other test files count rows, so what is published here must not reach them. */
export async function createWorld(
  name: string,
  overrides: [symbol, unknown][] = [],
): Promise<World> {
  const database = await createIsolatedDatabase(`sightings_${name}`);
  vi.stubEnv('TRUSTED_PROXY_HOPS', '1');
  const test = await createTestApp({
    env: { DATABASE_URL: database.url },
    overrides: [
      ...fakeSessions.overrides,
      ...fakePhotos.overrides,
      // A proof of work that takes no time.
      [CAPTCHA_CONFIG, { minCounter: 1, maxCounter: 20, ttlSeconds: 60 }],
      ...overrides,
    ],
  });
  // One server for the whole file, so that requests can run at the same time.
  await test.app.listen(0);
  vi.unstubAllEnvs();

  const close = async () => {
    await test.app.close();
    await database.drop();
  };
  return { ...test, prisma: test.app.get(PrismaService), close };
}

export async function solvedCaptcha(world: World): Promise<string> {
  const challenge = await world.app.get(CaptchaService).challenge();
  const solution = await solveChallenge({ challenge, deriveKey });
  return Buffer.from(JSON.stringify({ challenge, solution })).toString('base64');
}

const METERS_PER_DEGREE = 111_195;
const ROWS = 12;
let cell = 0;

/** A new place inland, more than 25 km from every other one of the file. */
export function somewhere(): LatLng {
  const [row, column] = [cell % ROWS, Math.floor(cell / ROWS)];
  cell += 1;
  return {
    lat: 38.3 + row * 0.3 + randomInt(1000) / 100_000,
    lng: -5.9 + column * 0.4 + randomInt(1000) / 100_000,
  };
}

export function north(meters: number, from: LatLng): LatLng {
  return { lat: from.lat + meters / METERS_PER_DEGREE, lng: from.lng };
}

export const HOUR = 60 * 60 * 1000;
export const ago = (hours: number) => new Date(Date.now() - hours * HOUR).toISOString();

/** A visitor with an address of their own, so that limits do not mix between tests. */
export class Visitor {
  readonly ip = `10.${randomInt(256)}.${randomInt(256)}.${randomInt(1, 255)}`;

  constructor(
    private readonly world: World,
    readonly userId?: string,
  ) {}

  send(method: 'get' | 'post' | 'patch' | 'put' | 'delete', path: string) {
    const test = request(this.world.app.getHttpServer())
      [method](`/api/v1${path}`)
      .set('X-Forwarded-For', this.ip);
    return this.userId ? test.set(TEST_USER_HEADER, this.userId) : test;
  }

  /** `POST /sightings` as a browser sends it, with a captcha unless they signed in. */
  async publish(
    data: object,
    { photo, key = randomUUID() }: { photo?: string; key?: string } = {},
  ) {
    const captcha = this.userId ? undefined : await solvedCaptcha(this.world);
    const test = this.send('post', '/sightings')
      .set('Idempotency-Key', key)
      .field('data', JSON.stringify({ captcha, ...data }));
    return photo === undefined ? test : test.attach('photo', Buffer.from(photo), 'photo.jpg');
  }
}

export const created = (response: { body: unknown }) =>
  (response.body as { data: CreatedSighting }).data;

export const errorOf = (response: { body: unknown }) =>
  (response.body as { error: { code: string; message: string; details?: unknown } }).error;

/** The least somebody who saw a dog has to say. */
export function seenDog(at: LatLng, extra: object = {}) {
  return {
    species: 'DOG',
    inCustody: false,
    location: { ...at, source: 'DEVICE' },
    occurredAt: ago(1),
    ...extra,
  };
}

/** A description that resembles the seeded reports enough to be critical. */
export const LIKE_TOBY = {
  colors: ['BROWN', 'WHITE'],
  size: 'MEDIUM',
  sex: 'MALE',
  coatLength: 'SHORT',
  collar: 'YES',
  collarColor: 'BLACK',
};

export async function createUser(world: World): Promise<string> {
  const { id } = await world.prisma.user.create({
    data: { email: `${randomUUID()}@example.test` },
  });
  return id;
}

const shortCode = () =>
  Array.from({ length: 6 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');

/** An owner's open report of a dog lost yesterday at `home`. */
export async function createReport(
  world: World,
  home: LatLng,
  data: Partial<Prisma.LostReportUncheckedCreateInput> = {},
) {
  const ownerUserId = data.ownerUserId ?? (await createUser(world));
  const species = data.species ?? 'DOG';
  const animal = await world.prisma.animal.create({
    data: { species, status: 'LOST', owners: { create: { userId: ownerUserId } } },
  });
  // A published zone shares neither coordinate with the place.
  const zone = { lat: north(230, home).lat, lng: home.lng + 0.001 };
  const report = await world.prisma.lostReport.create({
    data: {
      animalId: animal.id,
      status: 'OPEN',
      species,
      name: 'Toby',
      colors: ['BROWN', 'WHITE'],
      size: 'MEDIUM',
      sex: 'MALE',
      coatLength: 'SHORT',
      collar: 'YES',
      collarColor: 'BLACK',
      locationSource: 'DEVICE',
      lostAt: ago(24),
      publishedAt: ago(23),
      exactLat: home.lat,
      exactLng: home.lng,
      publicLat: zone.lat,
      publicLng: zone.lng,
      ...data,
      ownerUserId,
    },
  });
  const code = shortCode();
  await world.prisma.shortCode.create({ data: { code, lostReportId: report.id } });
  return { id: report.id, ownerUserId, code, home };
}

export const matchesOf = (world: World, sightingId: string) =>
  world.prisma.match.findMany({ where: { sightingId } });

export const messagesAbout = async (world: World, entityId: string) =>
  world.prisma.notification.findMany({
    where: { entityId },
    orderBy: [{ notBefore: 'asc' }, { key: 'asc' }],
  });
