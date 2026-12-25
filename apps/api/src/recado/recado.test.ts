import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AccountService } from '../account/account.service.js';
import { publishedReport } from '../common/testing/reports-fixtures.js';
import type { Person as Reporter } from '../common/testing/reports-app.js';
import { alertsOf } from '../digest/testing/alerts.js';
import type { Alerts } from '../digest/testing/alerts.js';
import { JobsWorker } from '../jobs/jobs.worker.js';
import { MailError } from '../mail/mailer.js';
import type { Email } from '../mail/mailer.js';
import { SinkMailer } from '../mail/sink.mailer.js';
import { createPushApp } from '../push/testing/app.js';
import type { Person, PushApp } from '../push/testing/app.js';
import { parseRecado, RECADO } from './recado.config.js';
import { RecadoMailer } from './recado.mailer.js';
import { fakeRecado } from './testing/fake-recado.js';
import type { FakeRecado } from './testing/fake-recado.js';

const HOME = { lat: 41.1189, lng: 1.2445 };
const SOON = { timeout: 8000, interval: 50 };
const MINUTE = 60_000;

let recado: FakeRecado;

beforeAll(async () => {
  recado = await fakeRecado();
});
beforeEach(() => {
  recado.state.down = false;
  recado.notifications.length = 0;
  recado.status = 'sent';
  recado.forgotten.length = 0;
});
afterAll(() => recado.close());

describe('the settings of the notification service', () => {
  it('should need the key with the address', () => {
    expect(parseRecado({})).toBeUndefined();
    // How the service is turned off, with its key still among the secrets.
    expect(parseRecado({ RECADO_URL: '', RECADO_API_KEY: 'key' })).toBeUndefined();
    expect(parseRecado({ RECADO_URL: 'http://recado:8080', RECADO_API_KEY: 'key' })).toBeDefined();
    expect(() => parseRecado({ RECADO_URL: 'http://recado:8080' })).toThrow('RECADO_API_KEY');
    expect(() => parseRecado({ RECADO_URL: 'recado', RECADO_API_KEY: 'secret-key' })).toThrow(
      /^(?!.*secret-key)/s,
    );
  });
});

describe('email through the service', () => {
  const email = (changes: Partial<Email> = {}): Email => ({
    id: randomUUID(),
    to: ['ana@example.test'],
    subject: 'Hi',
    text: 'Hi',
    html: '<p>Hi</p>',
    ...changes,
  });
  const mailers = () => {
    const direct = new SinkMailer({ sender: { email: 'levy@example.test', name: 'Levy' } });
    const bypassed: string[] = [];
    return {
      direct,
      bypassed,
      mailer: new RecadoMailer(recado.client, direct, (id) => bypassed.push(id)),
    };
  };

  it('should ask once for each address, however often it is sent', async () => {
    const { mailer, direct } = mailers();
    const message = email({ to: ['ana@example.test', 'eva@example.test'], replyTo: 'x@y.test' });

    await mailer.send(message);
    await mailer.send(message);
    // Written again, with another word.
    await mailer.send({ ...message, subject: 'Hello' });

    expect(recado.notifications.map((each) => each.email)).toEqual([
      { to: 'ana@example.test', subject: 'Hi', text: 'Hi', html: '<p>Hi</p>', replyTo: 'x@y.test' },
      { to: 'eva@example.test', subject: 'Hi', text: 'Hi', html: '<p>Hi</p>', replyTo: 'x@y.test' },
    ]);
    expect(direct.sent).toEqual([]);
  });

  it('should send by itself what is urgent when the service is down, and let the rest wait', async () => {
    const { mailer, direct, bypassed } = mailers();
    recado.state.down = true;
    const urgent = email({ priority: 'urgent' });

    await mailer.send(urgent);
    const later = mailer.send(email());

    await expect(later).rejects.toMatchObject({ retryable: true });
    await expect(later).rejects.toBeInstanceOf(MailError);
    expect(direct.sent).toEqual([urgent]);
    expect(bypassed).toEqual([urgent.id]);
  });
});

describe('push through the service', () => {
  let world: PushApp;
  let alerts: Alerts;

  beforeAll(async () => {
    world = await createPushApp('recado', { overrides: [[RECADO, recado.client]] });
    alerts = alertsOf(world);
  }, 60_000);
  afterAll(() => world.close());

  const owner = async () => {
    const person = await world.person();
    const { id, code } = await publishedReport(person as unknown as Reporter, {
      location: { ...HOME, source: 'DEVICE' },
    });
    return { person, id, code: code! };
  };
  const pushRow = (person: Person) =>
    world.prisma.notification.findFirstOrThrow({
      where: { recipientUserId: person.userId, channel: 'PUSH' },
    });
  const askedFor = (person: Person) =>
    recado.notifications.filter(({ userRef }) => userRef === person.userId);
  const mailsTo = (person: Person) => world.mails.filter(({ to }) => to.includes(person.email));

  it('should hand over an urgent push and keep its email, whatever happens there', async () => {
    const { person, code } = await owner();
    const browser = await world.subscribe(person);

    await alerts.sighting(HOME, { fromReportCode: code });
    await world.dispatch(new Date(Date.now() + 1000));

    const row = await pushRow(person);
    expect(askedFor(person)).toMatchObject([
      {
        idempotencyKey: `push:${row.id}`,
        type: 'SIGHTING_LINKED',
        priority: 'urgent',
        push: { data: { notificationId: row.id, tag: row.id, kind: 'urgent' }, dataOnly: true },
        ttlSeconds: 180,
      },
    ]);
    expect(askedFor(person)[0]!.email).toBeUndefined();
    // One that is waiting never takes the place of another.
    expect(askedFor(person)[0]!.push!.collapseKey).toBeUndefined();
    expect(recado.devices.get(person.userId)).toEqual([
      {
        provider: 'webpush',
        subscription: browser.subscription.credential,
        registeredAt: expect.any(String) as string,
      },
    ]);
    expect(world.push.web).toEqual([]);

    // The service took it and nobody has confirmed, for example because it is down.
    recado.state.down = true;
    expect(mailsTo(person)).toEqual([]);
    await world.dispatch(new Date(Date.now() + 4 * MINUTE));
    expect(mailsTo(person)).toHaveLength(1);
  });

  it('should let others wait for the phone, with an email if no service takes them', async () => {
    const { person, id, code } = await owner();
    const helper = await world.person();
    await world.subscribe(helper);
    await alerts.sighting(HOME, { fromReportCode: code, contact: { email: helper.email } }, helper);
    await person
      .as(person.client.post(`/api/v1/lost-reports/${id}/close`))
      .send({ reason: 'FOUND' })
      .expect(200);

    await world.dispatch(new Date(Date.now() + 1000));

    expect(askedFor(helper)).toMatchObject([
      {
        type: 'REPORT_CLOSED_THANKS',
        priority: 'normal',
        email: { to: helper.email },
        fallback: { unless: 'accepted' },
      },
    ]);
  });

  it('should send no email behind the alerts of a zone', async () => {
    const neighbour = await alerts.listener(HOME);

    await alerts.loss(HOME, 'Kira');
    await alerts.run();

    const [asked] = askedFor(neighbour);
    expect(asked).toMatchObject({ type: 'ZONE_NEW_REPORT', ttlSeconds: 4 * 3600 });
    expect(asked!.email).toBeUndefined();
  });

  it('should tell the service of the devices whose session is open, and only those', async () => {
    const { person, code } = await owner();
    await world.subscribe(person);
    await person.as(person.client.post('/api/v1/auth/logout')).expect(204);
    await world.prisma.deviceSession.create({
      data: {
        userId: person.userId,
        tokenHash: randomUUID(),
        platform: 'ANDROID',
        expiresAt: new Date(Date.now() + 60 * MINUTE),
        pushChannel: 'FCM',
        pushCredential: { token: 'registration-of-the-phone' },
      },
    });

    await alerts.sighting(HOME, { fromReportCode: code });
    await world.dispatch(new Date(Date.now() + 1000));

    expect(recado.devices.get(person.userId)).toEqual([
      { provider: 'fcm', platform: 'android', token: 'registration-of-the-phone' },
    ]);
  });

  it('should send the email of something urgent at its time when the service is down', async () => {
    const { person, code } = await owner();
    await world.subscribe(person);
    recado.state.down = true;

    await alerts.sighting(HOME, { fromReportCode: code });
    await world.dispatch(new Date(Date.now() + 1000));
    expect(mailsTo(person)).toEqual([]);
    expect(await pushRow(person)).toMatchObject({ status: 'PENDING' });

    await world.dispatch(new Date(Date.now() + 4 * MINUTE));
    expect(mailsTo(person)).toHaveLength(1);
    expect(await pushRow(person)).toMatchObject({ status: 'FAILED' });
  });

  it('should confirm what a device says it showed, and nothing without its proof', async () => {
    const { person, code } = await owner();
    await world.subscribe(person);
    await alerts.sighting(HOME, { fromReportCode: code });
    await world.dispatch(new Date(Date.now() + 1000));
    const { id } = await pushRow(person);
    const { token } = askedFor(person)[0]!.push!.data!;
    const acknowledge = (notificationId: string, proof: string) =>
      person.client.post('/api/v1/push-acks').send({ notificationId, token: proof }).expect(204);

    await acknowledge(id, `m.${'x'.repeat(43)}`);
    await acknowledge(randomUUID(), token!);
    expect((await pushRow(person)).deliveredAt).toBeNull();

    await acknowledge(id, token!);
    expect(await pushRow(person)).toMatchObject({ status: 'DELIVERED' });
  });

  it('should tell the service who left and what changed, and ask what became of a push', async () => {
    const worker = world.app.get(JobsWorker);
    const { person, code } = await owner();
    await world.subscribe(person);
    await worker.start();
    try {
      await alerts.sighting(HOME, { fromReportCode: code });
      await vi.waitFor(() => expect(askedFor(person)).toHaveLength(1), SOON);
      // The app was removed: its email does not wait for a confirmation.
      recado.status = 'failed';
      await vi.waitFor(() => expect(mailsTo(person)).toHaveLength(1), { timeout: 15_000 });

      await person.as(person.client.delete('/api/v1/me/push-subscription')).expect(204);
      await vi.waitFor(() => expect(recado.devices.get(person.userId)).toEqual([]), SOON);

      await world.app.get(AccountService).delete(person.userId, false);
      await vi.waitFor(() => expect(recado.forgotten).toContain(person.userId), SOON);
    } finally {
      await worker.onModuleDestroy();
    }
  }, 40_000);
});
