import { randomUUID } from 'node:crypto';
import { criticalDedupeKey } from '@huellas/shared';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createIsolatedDatabase } from '../crypto/testing/isolated-database.js';
import type { IsolatedDatabase } from '../crypto/testing/isolated-database.js';
import { MailError } from '../mail/mailer.js';
import { AT_ONCE, DISPATCH_INTERVAL_MS } from './dispatcher.js';
import type { QueuedRequest } from './outbox.js';
import { FakePush, createNotifications } from './testing/harness.js';
import { createChallenge, createUser, createWorld, subscribe } from './testing/world.js';

let database: IsolatedDatabase;
let notifications: ReturnType<typeof createNotifications>;
let world: Awaited<ReturnType<typeof createWorld>>;

const MINUTE = 60_000;

beforeAll(async () => {
  database = await createIsolatedDatabase('dispatcher');
}, 60_000);
afterAll(() => database.drop(), 60_000);
beforeEach(async () => {
  await database.prisma.notification.deleteMany();
  await database.prisma.deviceSession.deleteMany();
  world = await createWorld(database.prisma);
  notifications = createNotifications(database.prisma);
});

const reminder = (occurrence = '1'): QueuedRequest => ({
  key: 'REPORT_REMINDER',
  recipient: { userId: world.owner.id },
  entity: { type: 'LOST_REPORT', id: world.report.id },
  occurrence,
  params: { variant: 'first' },
});
/** Sends to one address take turns; these go to an address each. */
const reminderToAnother = async (occurrence: string): Promise<QueuedRequest> => ({
  ...reminder(occurrence),
  recipient: { userId: (await createUser(database.prisma)).id },
});
const linked = (): QueuedRequest => ({
  key: 'SIGHTING_LINKED',
  recipient: { userId: world.owner.id },
  entity: { type: 'SIGHTING', id: world.sightingId },
  params: { lostReportId: world.report.id },
});
const confirmed = (): QueuedRequest => ({
  key: 'SIGHTING_CONFIRMED',
  recipient: { userId: world.owner.id },
  entity: { type: 'SIGHTING', id: world.sightingId },
  params: { lostReportId: world.report.id },
});
const signInCode = async (): Promise<QueuedRequest> => {
  const challenge = await createChallenge(database.prisma);
  await database.prisma.authChallenge.update({
    where: { id: challenge.id },
    data: { expiresAt: new Date(Date.now() + 100 * MINUTE) },
  });
  return {
    key: 'LOGIN_CODE',
    recipient: null,
    entity: { type: 'AUTH_CHALLENGE', id: challenge.id },
  };
};

const queue = (request: QueuedRequest, outbox = notifications.outbox) =>
  database.prisma.$transaction((tx) => outbox.notify(tx, request));
const rows = () => database.prisma.notification.findMany({ orderBy: { channel: 'asc' } });
const row = async () => {
  const all = await rows();
  expect(all).toHaveLength(1);
  return all[0]!;
};
const later = (milliseconds: number, from = Date.now()) => new Date(from + milliseconds);

const refusal = (retryable: boolean) => () => {
  throw new MailError('The mail provider answered 500 internal', retryable);
};

describe('dispatching', () => {
  it('should send what is due and record when', async () => {
    await queue(reminder());
    const now = later(1000);

    expect(await notifications.dispatcher.dispatchDue(now)).toBe(1);

    expect(await row()).toMatchObject({ status: 'SENT', sentAt: now, failedAt: null });
    expect(await notifications.dispatcher.dispatchDue(now)).toBe(0);
    expect(notifications.mailer.sent).toHaveLength(1);
    expect(notifications.mailer.sent[0]!.id).toBe((await row()).id);
  });

  it('should leave for later what is not due', async () => {
    await queue({ ...reminder(), notBefore: later(10 * MINUTE) });

    await notifications.dispatcher.dispatchDue();

    expect(await row()).toMatchObject({ status: 'PENDING' });
    expect(notifications.mailer.sent).toEqual([]);
  });

  it('should take the critical and the codes before the rest', async () => {
    for (const occurrence of ['a', 'b', 'c', 'd']) await queue(reminder(occurrence));
    await queue(await signInCode());
    await queue(linked());

    // None leaves until as many as go at once are waiting: those are the first ones,
    // however long each took to write.
    const first: string[] = [];
    let leave: () => void;
    const together = new Promise<void>((resolve) => (leave = resolve));
    notifications.mailer.before = (email) => {
      if (first.length < AT_ONCE) first.push(email.subject.split(' ')[0]!);
      if (first.length === AT_ONCE) leave();
      return together;
    };

    await notifications.dispatcher.dispatchDue(later(1000));

    expect(first).toEqual(expect.arrayContaining(['Alguien', 'Tu']));
    expect(notifications.mailer.sent).toHaveLength(6);
  });

  it('should retry, waiting longer each time, and give up after a day', async () => {
    notifications.mailer.before = refusal(true);
    await queue(reminder());
    const start = Date.now() + 1000;
    const waits: number[] = [];
    let now = new Date(start);

    for (let attempt = 0; attempt < 60; attempt += 1) {
      await notifications.dispatcher.dispatchDue(now);
      const current = await row();
      if (current.status !== 'PENDING') break;
      expect(current.failedAt).toEqual(new Date(start));
      waits.push(current.notBefore.getTime() - now.getTime());
      now = current.notBefore;
    }

    expect(waits.slice(0, 5).map((wait) => wait / 1000)).toEqual([30, 30, 60, 120, 240]);
    expect(Math.max(...waits)).toBe(60 * MINUTE);
    expect(now.getTime() - start).toBeGreaterThanOrEqual(24 * 60 * MINUTE);
    expect(await row()).toMatchObject({ status: 'FAILED', failedAt: now, sentAt: null });
  });

  it('should forget the earlier failure once it gets through', async () => {
    notifications.mailer.before = refusal(true);
    await queue(reminder());
    await notifications.dispatcher.dispatchDue(later(1000));
    notifications.mailer.before = undefined;

    await notifications.dispatcher.dispatchDue(later(MINUTE));

    expect(await row()).toMatchObject({ status: 'SENT', failedAt: null });
    expect(notifications.mailer.sent).toHaveLength(1);
  });

  it('should not retry what can never be accepted', async () => {
    notifications.mailer.before = refusal(false);
    await queue(reminder());

    await notifications.dispatcher.dispatchDue(later(1000));

    expect(await row()).toMatchObject({ status: 'FAILED' });
  });

  it('should stop sending a sign-in code after ten minutes', async () => {
    notifications.mailer.before = refusal(true);
    await queue(await signInCode());
    const start = Date.now() + 1000;

    await notifications.dispatcher.dispatchDue(new Date(start));
    await notifications.dispatcher.dispatchDue(new Date(start + 10 * MINUTE));

    expect(await row()).toMatchObject({ status: 'FAILED' });
  });

  it('should send nothing for a code that was spent while waiting', async () => {
    const request = await signInCode();
    await queue(request);
    await database.prisma.authChallenge.update({
      where: { id: request.entity!.id },
      data: { consumedAt: new Date() },
    });

    await notifications.dispatcher.dispatchDue(later(1000));

    expect(await row()).toMatchObject({ status: 'CANCELLED' });
    expect(notifications.mailer.sent).toEqual([]);
  });

  it('should send nothing to who is no longer reachable', async () => {
    await queue({ ...confirmed(), recipient: { sightingId: world.sightingId } });
    await database.prisma.sightingContact.delete({ where: { sightingId: world.sightingId } });

    await notifications.dispatcher.dispatchDue(later(1000));

    expect(await row()).toMatchObject({ status: 'CANCELLED' });
  });

  it('should keep the address out of the logs when a send fails', async () => {
    notifications.mailer.before = () => {
      throw new Error('something broke');
    };
    await queue({ ...confirmed(), recipient: { sightingId: world.sightingId } });

    await notifications.dispatcher.dispatchDue(later(1000));
    notifications.mailer.before = refusal(true);
    await notifications.dispatcher.dispatchDue(later(2 * MINUTE));

    const output = notifications.logs.join();
    expect(output).toContain('Notification not sent');
    expect(output).not.toContain(world.sighterEmail);
    expect(output).not.toContain('@example.test');
    expect(await row()).toMatchObject({ status: 'PENDING' });
  });

  it('should set aside a row that breaks and send the others', async () => {
    await queue({
      key: 'SIGHTING_MAGIC_LINK',
      recipient: { sightingId: world.sightingId },
      entity: { type: 'SIGHTING', id: world.sightingId },
      params: { token: 'token' },
    });
    await database.prisma.notification.updateMany({
      data: { params: { sealed: 'AAAA', sealedVersion: 1 } },
    });
    await queue(reminder());
    const now = later(1000);

    await notifications.dispatcher.dispatchDue(now);

    expect((await rows()).map((each) => `${each.key} ${each.status}`).sort()).toEqual([
      'REPORT_REMINDER SENT',
      'SIGHTING_MAGIC_LINK PENDING',
    ]);
    const broken = await database.prisma.notification.findFirstOrThrow({
      where: { key: 'SIGHTING_MAGIC_LINK' },
    });
    expect(broken.notBefore.getTime()).toBeGreaterThan(now.getTime());
    expect(notifications.logs.join()).toContain('Notification failed');
  });

  it('should queue without reading the contact, and retry if it cannot be read', async () => {
    await database.prisma.sightingContact.update({
      where: { sightingId: world.sightingId },
      data: { emailCiphertext: Buffer.alloc(40) },
    });

    await queue({ ...confirmed(), recipient: { sightingId: world.sightingId } });
    await notifications.dispatcher.dispatchDue(later(1000));

    expect(await row()).toMatchObject({ status: 'PENDING' });
    expect((await row()).failedAt).not.toBeNull();
    expect(notifications.mailer.sent).toEqual([]);
  });

  it('should report a database that cannot be reached and try again', async () => {
    const down = createNotifications({
      $transaction: () => Promise.reject(new Error('connection refused')),
    } as never);

    await down.dispatcher.tick();

    expect(down.logs.join()).toContain('could not be dispatched');
  });
});

describe('two processes', () => {
  it('should never send the same message twice', async () => {
    const second = createNotifications(database.prisma);
    for (let index = 0; index < 30; index += 1) {
      await queue(await reminderToAnother(`${index}`));
    }
    const slow = () => new Promise((resolve) => setTimeout(resolve, 10));
    notifications.mailer.before = slow;
    second.mailer.before = slow;
    const now = later(1000);

    await Promise.all([
      notifications.dispatcher.dispatchDue(now),
      second.dispatcher.dispatchDue(now),
    ]);

    const sent = [...notifications.mailer.sent, ...second.mailer.sent].map((email) => email.id);
    expect(sent).toHaveLength(30);
    expect(new Set(sent).size).toBe(30);
    expect(notifications.mailer.sent.length).toBeGreaterThan(0);
    expect(second.mailer.sent.length).toBeGreaterThan(0);
  });

  it('should skip a locked message and take it when its holder dies', async () => {
    await queue(reminder());
    const holder = new pg.Client({ connectionString: database.url });
    await holder.connect();
    await holder.query('BEGIN');
    await holder.query('SELECT id FROM notifications FOR UPDATE');

    expect(await notifications.dispatcher.dispatchDue(later(1000))).toBe(0);

    await holder.end();
    await expect.poll(() => notifications.dispatcher.dispatchDue(later(1000))).toBe(1);
    expect(notifications.mailer.sent).toHaveLength(1);
  });

  it('should let a cancellation wait for a send in progress', async () => {
    let release = () => {};
    const started = new Promise<void>((resolve) => {
      notifications.mailer.before = () =>
        new Promise<void>((finish) => {
          release = finish;
          resolve();
        });
    });
    await queue(linked());
    const key = criticalDedupeKey(world.owner.id, world.report.id, world.sightingId);

    const sending = notifications.dispatcher.dispatchDue(later(1000));
    await started;
    const cancelling = database.prisma.$transaction((tx) => notifications.outbox.cancel(tx, key));
    await new Promise((resolve) => setTimeout(resolve, 100));
    release();
    await Promise.all([sending, cancelling]);

    expect(await row()).toMatchObject({ status: 'SENT' });
  });
});

describe('push and its email', () => {
  let push: FakePush;

  beforeEach(async () => {
    push = new FakePush();
    notifications = createNotifications(database.prisma, { push });
    await subscribe(database.prisma, world.owner.id);
  });

  const dispatch = (milliseconds: number) =>
    notifications.dispatcher.dispatchDue(later(milliseconds));
  const summary = async () =>
    (await rows()).map(({ channel, status }) => `${channel} ${status}`).sort();

  it('should email a critical push that nobody acknowledged, once', async () => {
    await queue(linked());

    await dispatch(1000);
    await dispatch(2 * MINUTE);
    expect(await summary()).toEqual(['PUSH SENT']);

    await dispatch(3 * MINUTE + 2000);
    await dispatch(10 * MINUTE);

    expect(await summary()).toEqual(['EMAIL SENT', 'PUSH SENT']);
    expect(push.sent).toHaveLength(1);
    expect(notifications.mailer.sent).toHaveLength(1);
    expect((await rows()).find((each) => each.channel === 'PUSH')!.fallbackSentAt).not.toBeNull();
  });

  it('should send no email once the device acknowledged', async () => {
    await queue(linked());
    await dispatch(1000);
    const { id } = await row();

    expect(await notifications.tracking.recordDelivery(id)).toBe(true);
    expect(await notifications.tracking.recordDelivery(id)).toBe(false);
    await dispatch(10 * MINUTE);

    expect(await summary()).toEqual(['PUSH DELIVERED']);
    expect(notifications.mailer.sent).toEqual([]);
  });

  it('should email in time when the push keeps failing, and not push afterwards', async () => {
    push.before = () => {
      throw new Error('push service down');
    };
    await queue(linked());
    await dispatch(1000);

    await dispatch(3 * MINUTE + 1000);
    push.before = undefined;
    await dispatch(20 * MINUTE);

    expect(await summary()).toEqual(['EMAIL SENT', 'PUSH FAILED']);
    expect(push.sent).toEqual([]);
    expect(notifications.mailer.sent).toHaveLength(1);
  });

  it.each([
    ['a critical message', linked],
    ['a message that goes by whatever there is', confirmed],
  ])('should email at once %s whose subscription is gone', async (_case, request) => {
    push.delivers = false;
    await queue(request());

    await dispatch(1000);
    await dispatch(2000);

    expect(await summary()).toEqual(['EMAIL SENT', 'PUSH FAILED']);
  });

  it('should email when the subscription disappeared before sending', async () => {
    await queue(linked());
    await database.prisma.deviceSession.deleteMany();

    await dispatch(1000);
    await dispatch(2000);

    expect(await summary()).toEqual(['EMAIL SENT', 'PUSH FAILED']);
  });

  it('should not turn into email a message that only goes by push and email both', async () => {
    push.delivers = false;
    await queue(reminder());

    await dispatch(1000);
    await dispatch(2000);

    expect(await summary()).toEqual(['EMAIL SENT', 'PUSH FAILED']);
    expect(notifications.mailer.sent).toHaveLength(1);
  });

  it('should push to whoever reported from their account', async () => {
    await database.prisma.sighting.update({
      where: { id: world.sightingId },
      data: { authorUserId: world.owner.id },
    });
    await queue({ ...confirmed(), recipient: { sightingId: world.sightingId } });

    await dispatch(1000);

    expect(await summary()).toEqual(['PUSH SENT']);
    expect(push.sent[0]).toMatchObject({ userId: world.owner.id });
  });

  it('should record the tap of the person it was for only', async () => {
    await queue(linked());
    await dispatch(1000);
    const { id } = await row();
    const { tracking } = notifications;

    expect(await tracking.recordOpening(id, { userId: randomUUID() })).toBe(false);
    expect(await tracking.recordOpening(id, { sightingId: world.sightingId })).toBe(false);
    expect(await tracking.recordOpening(id, {})).toBe(false);
    expect(await tracking.recordOpening(id, { userId: world.owner.id })).toBe(true);
    expect(await tracking.recordOpening(id, { userId: world.owner.id })).toBe(false);

    const opened = await row();
    expect(opened.status).toBe('OPENED');
    expect(opened.openedAt).not.toBeNull();
    expect(opened.deliveredAt).toEqual(opened.openedAt);
    await dispatch(10 * MINUTE);
    expect(notifications.mailer.sent).toEqual([]);
  });

  it('should keep the moment of delivery when it is opened later', async () => {
    await queue(linked());
    await dispatch(1000);
    const { id } = await row();
    const delivered = later(2000);

    await notifications.tracking.recordDelivery(id, delivered);
    await notifications.tracking.recordOpening(id, { userId: world.owner.id }, later(5000));

    expect((await row()).deliveredAt).toEqual(delivered);
  });
});

describe('the timer', () => {
  it('should run only outside tests and stop with the application', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    try {
      const idle = notifications.dispatcherFor('test');
      const busy = notifications.dispatcherFor('production');
      const tick = vi.spyOn(busy, 'tick').mockResolvedValue();
      const idleTick = vi.spyOn(idle, 'tick');
      idle.onApplicationBootstrap();
      busy.onApplicationBootstrap();

      vi.advanceTimersByTime(3 * DISPATCH_INTERVAL_MS);
      await busy.onModuleDestroy();
      await idle.onModuleDestroy();
      vi.advanceTimersByTime(3 * DISPATCH_INTERVAL_MS);

      expect(tick).toHaveBeenCalledTimes(3);
      expect(idleTick).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('should not overlap rounds, and wait for those in progress when stopping', async () => {
    const held: (() => void)[] = [];
    let release = false;
    const started = new Promise<void>((resolve) => {
      notifications.mailer.before = () =>
        new Promise<void>((finish) => {
          if (release) return finish();
          held.push(finish);
          if (held.length === AT_ONCE) resolve();
        });
    });
    for (const occurrence of ['a', 'b', 'c', 'd', 'e']) {
      const request = await reminderToAnother(occurrence);
      await queue({ ...request, notBefore: new Date(Date.now() - 1000) });
    }

    const first = notifications.dispatcher.tick();
    await started;
    await notifications.dispatcher.tick();
    let stopped = false;
    const stopping = notifications.dispatcher.onModuleDestroy().then(() => (stopped = true));
    expect(stopped).toBe(false);
    release = true;
    held.forEach((finish) => finish());
    await Promise.all([first, stopping]);

    // Only those in progress: the others wait for the next start.
    expect(notifications.mailer.sent).toHaveLength(AT_ONCE);
    expect((await rows()).map((each) => each.status).sort()).toEqual([
      'PENDING',
      'PENDING',
      'SENT',
      'SENT',
      'SENT',
    ]);
  });
});
