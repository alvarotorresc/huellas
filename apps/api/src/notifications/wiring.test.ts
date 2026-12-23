// The module inside the real application, with the modules that call it.
import { randomUUID } from 'node:crypto';
import { DiscoveryService } from '@nestjs/core';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createTestApp } from '../../test/app.js';
import type { TestApp } from '../../test/app.js';
import { EMAIL_CHANGE_NOTICE } from '../auth/index.js';
import type { EmailChangeNotice } from '../auth/index.js';
import { ErasureStepProvider } from '../common/ports/erasure-step.port.js';
import type { ErasureStep } from '../common/ports/erasure-step.port.js';
import { createIsolatedDatabase } from '../crypto/testing/isolated-database.js';
import type { IsolatedDatabase } from '../crypto/testing/isolated-database.js';
import { MailError, MAILER } from '../mail/mailer.js';
import type { SinkMailer } from '../mail/sink.mailer.js';
import { NotificationDispatcher } from './dispatcher.js';
import { NotificationsErasureStep } from './notifications.erasure.js';
import { createUser, createWorld } from './testing/world.js';

let database: IsolatedDatabase;
let test: TestApp;
let mailer: SinkMailer;
let dispatcher: NotificationDispatcher;
const server = () => request(test.app.getHttpServer());

beforeAll(async () => {
  database = await createIsolatedDatabase('wiring');
  test = await createTestApp({ env: { DATABASE_URL: database.url } });
  mailer = test.app.get<SinkMailer>(MAILER, { strict: false });
  dispatcher = test.app.get(NotificationDispatcher, { strict: false });
}, 60_000);
afterAll(async () => {
  await test.app.close();
  await database.drop();
}, 60_000);

describe('a sign-in code', () => {
  it('should travel from the request to an email whose code works', async () => {
    const email = `${randomUUID()}@example.test`;
    const asked = await server().post('/api/v1/auth/code').send({ email }).expect(202);
    const { requestId } = (asked.body as { data: { requestId: string } }).data;

    await dispatcher.dispatchDue(new Date(Date.now() + 1000));

    const sent = mailer.sent.find((message) => message.to.includes(email))!;
    const code = /\b\d{6}\b/.exec(sent.text)![0];
    await server()
      .post('/api/v1/auth/code/verify')
      .send({ email, code, requestId, platform: 'WEB', timeZone: 'Europe/Madrid' })
      .expect(200);
    const stored = await database.prisma.notification.findMany();
    expect(JSON.stringify(stored)).not.toContain(code);
    expect(test.logs.join()).not.toContain(email);
  });
});

describe('what other modules find', () => {
  it('should register its step of deleting an account', () => {
    const steps = test.app
      .get(DiscoveryService, { strict: false })
      .getProviders({ metadataKey: ErasureStepProvider.KEY })
      .map((provider) => provider.instance as ErasureStep);

    expect(steps).toContainEqual(expect.any(NotificationsErasureStep));
    expect(steps.find((step) => step instanceof NotificationsErasureStep)!.order).toBe(90);
  });

  it('should tell the previous address when the account email changes', async () => {
    const notice = test.app.get<EmailChangeNotice>(EMAIL_CHANGE_NOTICE, { strict: false });
    const before = mailer.sent.length;

    await database.prisma.$transaction((tx) => notice.notifyPrevious(tx, 'old@example.test'));

    await expect.poll(() => mailer.sent.length).toBe(before + 1);
    expect(mailer.sent.at(-1)).toMatchObject({ to: ['old@example.test'] });
    expect(mailer.sent.at(-1)!.subject).toContain('ha cambiado');
  });

  it('should not fail the change when that email cannot be sent', async () => {
    const notice = test.app.get<EmailChangeNotice>(EMAIL_CHANGE_NOTICE, { strict: false });
    const send = vi.spyOn(mailer, 'send').mockRejectedValue(new MailError('refused', true));
    try {
      await database.prisma.$transaction((tx) => notice.notifyPrevious(tx, 'old@example.test'));
      await expect.poll(() => test.logs.join()).toContain('was not told');
    } finally {
      send.mockRestore();
    }
    expect(test.logs.join()).not.toContain('old@example.test');
  });
});

describe('deleting an account', () => {
  it('should forget its messages and say goodbye to the address it had', async () => {
    const step = test.app.get(NotificationsErasureStep, { strict: false });
    const { prisma } = database;
    await prisma.notification.deleteMany();
    const world = await createWorld(prisma);
    const bystander = await createUser(prisma);
    for (const userId of [world.owner.id, bystander.id]) {
      await prisma.notification.create({
        data: {
          key: 'REPORT_ARCHIVED',
          channel: 'EMAIL',
          recipientUserId: userId,
          dedupeKey: `old:${userId}`,
          status: 'SENT',
        },
      });
    }

    await prisma.$transaction(async (tx) => {
      await step.erase(tx, world.owner.id);
      await tx.user.update({
        where: { id: world.owner.id },
        data: { email: null, emailVerifiedAt: null, status: 'DELETED', deletedAt: new Date() },
      });
    });

    const left = await prisma.notification.findMany({ orderBy: { createdAt: 'asc' } });
    expect(left.map((row) => row.key)).toEqual(['REPORT_ARCHIVED', 'ACCOUNT_DELETED_SUMMARY']);
    expect(left[0]!.recipientUserId).toBe(bystander.id);
    expect(JSON.stringify(left)).not.toContain(world.owner.email);

    await dispatcher.dispatchDue(new Date(Date.now() + 1000));

    expect(mailer.sent.at(-1)).toMatchObject({ to: [world.owner.email] });
    const summary = await prisma.notification.findFirstOrThrow({
      where: { key: 'ACCOUNT_DELETED_SUMMARY' },
    });
    expect(summary).toMatchObject({ status: 'SENT', params: {} });
  });

  it('should have nothing to say to an account without an address', async () => {
    const step = test.app.get(NotificationsErasureStep, { strict: false });
    const mute = await createUser(database.prisma, { email: null });

    await database.prisma.$transaction((tx) => step.erase(tx, mute.id));

    const queued = await database.prisma.notification.count({ where: { status: 'PENDING' } });
    expect(queued).toBe(0);
  });
});
