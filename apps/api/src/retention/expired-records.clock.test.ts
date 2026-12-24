// The purge looks at every row of its tables, so it has a database of its own.
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createTestApp } from '../../test/app.js';
import type { TestApp } from '../../test/app.js';
import { ClockScheduler } from '../clocks/clock-scheduler.js';
import { createIsolatedDatabase } from '../crypto/testing/isolated-database.js';
import type { IsolatedDatabase } from '../crypto/testing/isolated-database.js';
import { PrismaService } from '../database/prisma.service.js';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const now = new Date();
const ago = (ms: number) => new Date(now.getTime() - ms);
const ahead = (ms: number) => new Date(now.getTime() + ms);

let database: IsolatedDatabase;
let test: TestApp;
let prisma: PrismaService;

beforeAll(async () => {
  database = await createIsolatedDatabase('purge');
  test = await createTestApp({ env: { DATABASE_URL: database.url } });
  prisma = test.app.get(PrismaService);
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await test.app.close();
  await database.drop();
});

/** A round of every clock, as the timer runs it. */
async function round() {
  const rounds = await test.app.get(ClockScheduler).runAll(now);
  expect(rounds).toContainEqual({ clock: 'ExpiredRecordsClock', outcome: 'ran' });
}

describe('purging what has expired', () => {
  it('should keep codes and sign-in links for a day, and then delete them', async () => {
    const challenge = async (createdAt: Date, expiresAt: Date) => {
      const { id } = await prisma.authChallenge.create({
        data: {
          email: `${randomUUID()}@example.test`,
          kind: 'LOGIN_CODE',
          secretHash: randomUUID(),
          createdAt,
          expiresAt,
        },
      });
      return id;
    };
    await challenge(ago(DAY + HOUR), ago(DAY));
    // Expired, but the code it holds may be the only one in an inbox.
    const recent = await challenge(ago(DAY - HOUR), ago(DAY - 2 * HOUR));

    await round();

    const left = await prisma.authChallenge.findMany({ select: { id: true } });
    expect(left.map(({ id }) => id)).toEqual([recent]);
  });

  it('should delete the links of sightings that were replaced a day ago', async () => {
    const { id: sightingId } = await prisma.sighting.create({
      data: {
        species: 'DOG',
        inCustody: false,
        occurredAt: ago(HOUR),
        exactLat: 40,
        exactLng: -3,
        publicLat: 40.001,
        publicLng: -3.001,
      },
    });
    const link = async (revokedAt: Date | null) => {
      const data = { sightingId, createdAt: ago(400 * DAY), revokedAt };
      return (await prisma.magicLink.create({ data })).id;
    };
    const live = await link(null);
    const justReplaced = await link(ago(HOUR));
    await link(ago(2 * DAY));

    await round();

    const left = await prisma.magicLink.findMany({ select: { id: true } });
    expect(left.map(({ id }) => id).sort()).toEqual([live, justReplaced].sort());
  });

  it('should delete a session ninety days after it stopped working', async () => {
    const { id: userId } = await prisma.user.create({
      data: { email: `${randomUUID()}@example.test` },
    });
    const session = async (expiresAt: Date, revokedAt: Date | null = null) => {
      const { id } = await prisma.deviceSession.create({
        data: {
          userId,
          platform: 'WEB',
          tokenHash: randomUUID(),
          expiresAt,
          revokedAt,
          status: revokedAt ? 'EXPIRED' : 'ACTIVE',
        },
      });
      return id;
    };
    const kept = [
      await session(ahead(DAY)),
      await session(ago(89 * DAY)),
      await session(ahead(DAY), ago(89 * DAY)),
    ];
    await session(ago(91 * DAY));
    await session(ahead(DAY), ago(91 * DAY));

    await round();

    const left = await prisma.deviceSession.findMany({ select: { id: true } });
    expect(left.map(({ id }) => id).sort()).toEqual(kept.sort());
  });

  it('should delete the numbers for Google once they expire', async () => {
    const nonce = (expiresAt: Date) =>
      prisma.googleNonce.create({ data: { hash: randomUUID(), expiresAt } });
    await nonce(ago(HOUR));
    const { hash } = await nonce(ahead(HOUR));

    await round();

    expect(await prisma.googleNonce.findMany()).toMatchObject([{ hash }]);
  });

  it('should delete the idempotency keys whose day is over', async () => {
    const key = (expiresAt: Date) =>
      prisma.idempotencyKey.create({
        data: { scope: 'test', key: randomUUID(), requestHash: 'hash', expiresAt },
      });
    await key(ago(HOUR));
    const { key: kept } = await key(ahead(HOUR));

    await round();

    expect(await prisma.idempotencyKey.findMany()).toMatchObject([{ key: kept }]);
  });
});
