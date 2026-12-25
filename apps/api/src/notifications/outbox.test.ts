import { randomUUID } from 'node:crypto';
import { criticalDedupeKey } from '@levy/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createIsolatedDatabase } from '../crypto/testing/isolated-database.js';
import type { IsolatedDatabase } from '../crypto/testing/isolated-database.js';
import { QUOTAS } from '../rate-limit/index.js';
import type { QueuedRequest } from './outbox.js';
import { FakePush, createNotifications } from './testing/harness.js';
import {
  createChallenge,
  createShelter,
  createUser,
  createWorld,
  subscribe,
} from './testing/world.js';

let database: IsolatedDatabase;
let notifications: ReturnType<typeof createNotifications>;
let world: Awaited<ReturnType<typeof createWorld>>;

beforeAll(async () => {
  database = await createIsolatedDatabase('outbox');
  notifications = createNotifications(database.prisma);
}, 60_000);
afterAll(() => database.drop(), 60_000);
beforeEach(async () => {
  await database.prisma.notification.deleteMany();
  world = await createWorld(database.prisma);
});

const rows = () =>
  database.prisma.notification.findMany({ orderBy: [{ createdAt: 'asc' }, { channel: 'asc' }] });
const notify = (request: QueuedRequest, outbox = notifications.outbox) =>
  database.prisma.$transaction((tx) => outbox.notify(tx, request));
const cancel = (key: string) =>
  database.prisma.$transaction((tx) => notifications.outbox.cancel(tx, key));
const pairKey = () => criticalDedupeKey(world.owner.id, world.report.id, world.sightingId);

const aboutPair = (key: 'STRONG_MATCH' | 'SIGHTING_LINKED'): QueuedRequest => ({
  key,
  recipient: { userId: world.owner.id },
  entity: { type: 'SIGHTING', id: world.sightingId },
  params: { lostReportId: world.report.id },
});
const reminder = (): QueuedRequest => ({
  key: 'REPORT_REMINDER',
  recipient: { userId: world.owner.id },
  entity: { type: 'LOST_REPORT', id: world.report.id },
  occurrence: '1-1',
  params: { variant: 'first' },
});

describe('the outbox', () => {
  it('should write the message only if the change is written', async () => {
    const change = database.prisma.$transaction(async (tx) => {
      await notifications.outbox.notify(tx, reminder());
      throw new Error('the change failed');
    });

    await expect(change).rejects.toThrow('the change failed');
    expect(await rows()).toEqual([]);
  });

  it('should queue the same message once, however often it is asked for', async () => {
    await notify(reminder());
    await notify(reminder());
    await Promise.all([notify(reminder()), notify(reminder())]);

    expect(await rows()).toMatchObject([
      { key: 'REPORT_REMINDER', channel: 'EMAIL', status: 'PENDING', critical: false },
    ]);

    await notify({ ...reminder(), occurrence: '1-2' });
    expect(await rows()).toHaveLength(2);
  });

  it('should let few urgent messages leave at once, also when all come together', async () => {
    const seen = Array.from({ length: 12 }, () => randomUUID());

    await Promise.all(
      seen.map((id) =>
        notify({ ...aboutPair('SIGHTING_LINKED'), entity: { type: 'SIGHTING', id } }),
      ),
    );

    const waiting = (await rows()).map(({ notBefore }) => notBefore.getTime() > Date.now() + 1000);
    // The rest leave as one when the hour is over.
    expect(waiting.sort()).toEqual([
      ...Array<boolean>(QUOTAS.urgentAtOncePerReport).fill(false),
      true,
    ]);
  });

  it('should respect the moment asked for', async () => {
    const notBefore = new Date(Date.now() + 3_600_000);

    await notify({ ...reminder(), notBefore });

    expect((await rows())[0]!.notBefore).toEqual(notBefore);
  });

  it('should hold the announcement of a match for two minutes', async () => {
    const before = Date.now();

    await notify(aboutPair('STRONG_MATCH'));

    const [row] = await rows();
    expect(row!.dedupeKey).toBe(pairKey());
    expect(row!.critical).toBe(true);
    expect(row!.notBefore.getTime() - before).toBeGreaterThanOrEqual(120_000);
    expect(row!.notBefore.getTime() - before).toBeLessThan(130_000);
  });

  it('should drop the announcement when a person links the pair first', async () => {
    await notify(aboutPair('STRONG_MATCH'));

    await cancel(pairKey());
    expect(await rows()).toMatchObject([{ key: 'STRONG_MATCH', status: 'CANCELLED' }]);
    await notify(aboutPair('SIGHTING_LINKED'));

    expect(await rows()).toMatchObject([{ key: 'SIGHTING_LINKED', status: 'PENDING' }]);
    expect((await rows())[0]!.notBefore.getTime()).toBeLessThanOrEqual(Date.now() + 1000);
  });

  it('should send only the link even when nobody cancels the announcement', async () => {
    await notify(aboutPair('STRONG_MATCH'));
    await notify(aboutPair('SIGHTING_LINKED'));
    await notify(aboutPair('STRONG_MATCH'));

    expect(await rows()).toMatchObject([{ key: 'SIGHTING_LINKED', status: 'PENDING' }]);
  });

  it.each(['SENT', 'DELIVERED', 'OPENED', 'FAILED'] as const)(
    'should not tell a pair again once it is %s',
    async (status) => {
      await notify(aboutPair('STRONG_MATCH'));
      await database.prisma.notification.updateMany({ data: { status } });

      await notify(aboutPair('SIGHTING_LINKED'));
      await cancel(pairKey());

      expect(await rows()).toMatchObject([{ key: 'STRONG_MATCH', status }]);
    },
  );

  it('should announce a match again if the earlier one was never sent', async () => {
    await notify(aboutPair('STRONG_MATCH'));
    await cancel(pairKey());

    await notify(aboutPair('STRONG_MATCH'));

    expect(await rows()).toMatchObject([{ status: 'PENDING', failedAt: null }]);
  });

  it('should replace the announcement across channels too', async () => {
    const push = createNotifications(database.prisma, { push: new FakePush() });
    const session = await subscribe(database.prisma, world.owner.id);
    await notify(aboutPair('STRONG_MATCH'), push.outbox);
    await database.prisma.deviceSession.delete({ where: { id: session.id } });

    await notify(aboutPair('SIGHTING_LINKED'), push.outbox);

    expect(
      (await rows()).map(({ key, channel, status }) => `${key} ${channel} ${status}`).sort(),
    ).toEqual(['SIGHTING_LINKED EMAIL PENDING', 'STRONG_MATCH PUSH CANCELLED']);
  });

  it('should never keep a code, a token or an address as written', async () => {
    await notify({
      key: 'SIGHTING_MAGIC_LINK',
      recipient: { sightingId: world.sightingId },
      entity: { type: 'SIGHTING', id: world.sightingId },
      params: { token: 'very-secret-token', email: 'ana@example.test' },
    });

    const [row] = await rows();
    expect(JSON.stringify(row)).not.toMatch(/very-secret-token|ana@example/);
    expect(row!.params).toHaveProperty('sealed');

    await cancel(row!.dedupeKey);
    expect((await rows())[0]!.params).toEqual({});
  });

  it.each<[string, () => QueuedRequest, string]>([
    ['the wrong entity', () => ({ ...reminder(), entity: null }), 'entity is a LOST_REPORT'],
    [
      'a missing identifier',
      () => ({ ...aboutPair('STRONG_MATCH'), params: {} }),
      'missing param "lostReportId"',
    ],
    ['a missing variant', () => ({ ...reminder(), params: {} }), 'one of first, second'],
    [
      'text among the params',
      () => ({ ...reminder(), params: { variant: 'first', note: 'Ana vive en la calle Real' } }),
      'not an identifier',
    ],
    ['no recipient', () => ({ ...reminder(), recipient: null }), 'no recipient'],
    [
      'a critical message for a shelter',
      () => ({ ...aboutPair('STRONG_MATCH'), recipient: { shelterId: randomUUID() } }),
      'account of the owner',
    ],
  ])('should refuse %s', async (_case, request, message) => {
    await expect(notify(request())).rejects.toThrow(message);
    expect(await rows()).toEqual([]);
  });

  it('should not write to somebody who turned that off', async () => {
    const update = (data: object) =>
      database.prisma.user.update({ where: { id: world.owner.id }, data });
    const updated = (): QueuedRequest => ({
      key: 'LINKED_SIGHTING_UPDATED',
      recipient: { userId: world.owner.id },
      entity: { type: 'SIGHTING', id: world.sightingId },
      params: { lostReportId: world.report.id },
    });
    await subscribe(database.prisma, world.owner.id);
    const push = createNotifications(database.prisma, { push: new FakePush() });

    await update({ reportRemindersEnabled: false, reportUpdatesEnabled: false });
    await notify(reminder(), push.outbox);
    await notify(updated(), push.outbox);
    expect(await rows()).toEqual([]);

    await update({ reportRemindersEnabled: true, reportUpdatesEnabled: true, emailOptIn: false });
    await notify(reminder(), push.outbox);
    await notify(updated(), push.outbox);
    expect((await rows()).map((row) => row.channel)).toEqual(['PUSH', 'PUSH']);
  });

  it('should still send the critical and the transactional to who wants no email', async () => {
    await database.prisma.user.update({
      where: { id: world.owner.id },
      data: { emailOptIn: false },
    });

    await notify(aboutPair('SIGHTING_LINKED'));
    await notify(reminder());

    expect(await rows()).toMatchObject([{ key: 'SIGHTING_LINKED', channel: 'EMAIL' }]);
  });

  it('should respect the digest and the shelter settings', async () => {
    await database.prisma.user.update({
      where: { id: world.owner.id },
      data: { quietDigestEnabled: false },
    });
    const { shelter } = await createShelter(database.prisma, { matchEmailsEnabled: false });
    await subscribe(database.prisma, world.owner.id);
    const push = createNotifications(database.prisma, { push: new FakePush() });

    await notify(
      {
        key: 'ZONE_QUIET_DIGEST',
        recipient: { userId: world.owner.id },
        entity: { type: 'ZONE_DIGEST', id: world.owner.id },
        params: { lost: '1', seen: '2', zoneIds: randomUUID() },
      },
      push.outbox,
    );
    await notify({
      key: 'SHELTER_REPORT_MATCH',
      recipient: { shelterId: shelter.id },
      entity: { type: 'SIGHTING', id: world.sightingId },
    });

    expect(await rows()).toEqual([]);
  });

  it('should queue nothing for somebody who cannot be reached', async () => {
    const mute = await createUser(database.prisma, { email: null });
    await database.prisma.sightingContact.delete({ where: { sightingId: world.sightingId } });
    const spent = await createChallenge(database.prisma);
    await database.prisma.authChallenge.update({
      where: { id: spent.id },
      data: { consumedAt: new Date() },
    });

    await notify({ ...reminder(), recipient: { userId: mute.id } });
    await notify({
      key: 'CUSTODY_CHECK',
      recipient: { sightingId: world.sightingId },
      entity: { type: 'SIGHTING', id: world.sightingId },
    });
    await notify({
      key: 'LOGIN_CODE',
      recipient: null,
      entity: { type: 'AUTH_CHALLENGE', id: spent.id },
    });
    await notify({
      key: 'SIGHTING_CONFIRMATION_REVERTED',
      recipient: { sightingId: randomUUID() },
      entity: { type: 'SIGHTING', id: world.sightingId },
    });

    expect(await rows()).toEqual([]);
  });
});
