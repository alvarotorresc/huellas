import { generateKeyPairSync, randomInt, randomUUID } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ALPHABET } from '@huellas/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { NOTIFICATION_PORT } from '../common/ports/notification.port.js';
import type { NotificationPort, NotificationRequest } from '../common/ports/notification.port.js';
import { parsePushConfig } from './push.config.js';
import { createPushApp } from './testing/app.js';
import type { Person, PushApp } from './testing/app.js';

const MINUTE = 60_000;
const shortCode = () =>
  Array.from({ length: 6 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
const later = (minutes: number) => new Date(Date.now() + minutes * MINUTE);

let world: PushApp;

beforeAll(async () => {
  world = await createPushApp('push');
});
afterAll(() => world.close());
beforeEach(async () => {
  await world.prisma.notification.deleteMany();
  await world.prisma.deviceSession.updateMany({ data: { pushChannel: 'NONE' } });
  world.push.web.length = 0;
  world.push.fcm.length = 0;
  world.mails.length = 0;
});

const subscribeTo = (person: Person, body: object) =>
  person.as(person.client.put('/api/v1/me/push-subscription')).send(body);
const session = (person: Person) =>
  world.prisma.deviceSession.findUniqueOrThrow({ where: { id: person.sessionId } });
const queue = (request: NotificationRequest) =>
  world.prisma.$transaction((tx) =>
    world.app.get<NotificationPort>(NOTIFICATION_PORT).notify(tx, request),
  );
const rows = () =>
  world.prisma.notification.findMany({ orderBy: [{ channel: 'asc' }, { createdAt: 'asc' }] });
const states = async () => (await rows()).map((row) => `${row.channel} ${row.status}`).sort();
const acknowledge = (notificationId: string, token: string) =>
  world
    .person()
    .then((anybody) =>
      anybody.client.post('/api/v1/push-acks').send({ notificationId, token }).expect(204),
    );

/** An owner with an open report and a sighting of it, to be told about. */
async function lossOf(person: Person) {
  const animal = await world.prisma.animal.create({
    data: {
      species: 'DOG',
      name: 'Toby',
      status: 'LOST',
      owners: { create: { userId: person.userId } },
    },
  });
  const point = { exactLat: 37.384317, exactLng: -6.001523, publicLat: 37.381, publicLng: -6.002 };
  const report = await world.prisma.lostReport.create({
    data: {
      animalId: animal.id,
      ownerUserId: person.userId,
      status: 'OPEN',
      species: 'DOG',
      name: 'Toby',
      areaLabel: 'Triana',
      lostAt: new Date(Date.now() - 3_600_000),
      publishedAt: new Date(),
      locationSource: 'DEVICE',
      ...point,
    },
  });
  await world.prisma.shortCode.create({ data: { code: shortCode(), lostReportId: report.id } });
  const sighting = await world.prisma.sighting.create({
    data: {
      species: 'DOG',
      inCustody: false,
      occurredAt: new Date(),
      locationSource: 'DEVICE',
      ...point,
    },
  });
  const linked: NotificationRequest = {
    key: 'SIGHTING_LINKED',
    recipient: { userId: person.userId },
    entity: { type: 'SIGHTING', id: sighting.id },
    params: { lostReportId: report.id },
  };
  const confirmed: NotificationRequest = {
    key: 'SIGHTING_CONFIRMED',
    recipient: { userId: person.userId },
    entity: { type: 'SIGHTING', id: sighting.id },
    params: { lostReportId: report.id },
    occurrence: randomUUID(),
  };
  return { report, sighting, linked, confirmed };
}

describe('subscribing to push', () => {
  it('should keep the subscription of a browser on its session, and remove it', async () => {
    const person = await world.person();
    const browser = await world.subscribe(person);

    expect(await session(person)).toMatchObject({
      pushChannel: 'WEB_PUSH',
      pushCredential: { endpoint: browser.endpoint, ...browser.keys },
    });
    await person.as(person.client.delete('/api/v1/me/push-subscription')).expect(204);
    expect(await session(person)).toMatchObject({ pushChannel: 'NONE', pushCredential: null });
  });

  it('should keep the registration of an Android app', async () => {
    const person = await world.person();

    await subscribeTo(person, { channel: 'FCM', credential: { token: 'd'.repeat(40) } }).expect(
      204,
    );

    expect(await session(person)).toMatchObject({ pushChannel: 'FCM' });
  });

  it('should need a session', async () => {
    const person = await world.person();

    await person.client.put('/api/v1/me/push-subscription').send({}).expect(401);
    await person.client.delete('/api/v1/me/push-subscription').expect(401);
  });

  it.each([
    ['another server', { endpoint: 'https://attacker.example/push' }],
    ['a machine of the network', { endpoint: 'http://127.0.0.1:1/push' }],
    ['a key that is not one', { keys: { p256dh: 'A'.repeat(87), auth: 'B'.repeat(22) } }],
    ['a short secret', { keys: { p256dh: 'A'.repeat(87), auth: 'B' } }],
  ])('should refuse a subscription with %s', async (_case, changes) => {
    const person = await world.person();
    const browser = world.push.browser();

    await subscribeTo(person, {
      channel: 'WEB_PUSH',
      credential: { ...browser.subscription.credential, ...changes },
    }).expect(400);

    expect(await session(person)).toMatchObject({ pushChannel: 'NONE' });
  });

  it('should give a device to whoever subscribes it last, and to them alone', async () => {
    const before = await world.person();
    const after = await world.person();
    const browser = await world.subscribe(before);

    await subscribeTo(after, browser.subscription).expect(204);

    expect(await session(before)).toMatchObject({ pushChannel: 'NONE', pushCredential: null });
    expect(await session(after)).toMatchObject({ pushChannel: 'WEB_PUSH' });
  });
});

describe('pushing to a browser', () => {
  it('should send an encrypted message signed by the server, with the least it needs', async () => {
    const owner = await world.person();
    const browser = await world.subscribe(owner);
    const { linked, report } = await lossOf(owner);
    await queue(linked);

    await world.dispatch();

    const [sent] = world.push.web;
    expect(sent!.headers).toMatchObject({
      'content-encoding': 'aes128gcm',
      ttl: '180',
      urgency: 'high',
    });
    // Nothing waiting is replaced by a critical message, nor replaces one.
    expect(sent!.headers.topic).toBeUndefined();
    await expect(world.push.verifyVapid(sent!.headers.authorization!)).resolves.toMatchObject({
      sub: 'mailto:push@example.test',
    });
    const message = browser.read(sent!.body);
    const [row] = await rows();
    expect(message).toMatchObject({
      notificationId: row!.id,
      title: 'Alguien ha visto a Toby',
      url: `http://localhost:3100/n/${row!.id}`,
    });
    expect(message.kind).toBe('urgent');
    expect(Object.keys(message).sort()).toEqual([
      'actions',
      'body',
      'kind',
      'notificationId',
      'tag',
      'title',
      'token',
      'url',
    ]);
    // Neither a place, nor a number, nor an address of anybody.
    const text = JSON.stringify(message);
    for (const secret of [report.exactLat, report.publicLat, 'Triana', owner.email]) {
      expect(text).not.toContain(String(secret));
    }
  });

  it('should not leave the placeholder of a link in the text of a push', async () => {
    const owner = await world.person();
    const browser = await world.subscribe(owner);
    const { confirmed } = await lossOf(owner);
    await queue(confirmed);

    await world.dispatch();

    const { body, kind } = browser.read(world.push.web[0]!.body);
    expect(body).toContain('no pagues y denúncialo.');
    expect(body).not.toContain('{');
    expect(kind).toBe('updates');
    // A later one about the same thing takes the place of one still waiting.
    expect(world.push.web[0]!.headers.topic).toMatch(/^[\w-]{32}$/);
  });

  it('should reach every device of the person', async () => {
    const owner = await world.person();
    await world.subscribe(owner);
    const phone = await world.person({ data: {} });
    await world.prisma.deviceSession.update({
      where: { id: phone.sessionId },
      data: {
        userId: owner.userId,
        pushChannel: 'FCM',
        pushCredential: { token: 'f'.repeat(40) },
      },
    });
    const { linked } = await lossOf(owner);
    await queue(linked);

    await world.dispatch();

    expect(world.push.web).toHaveLength(1);
    expect(world.push.fcm).toHaveLength(1);
    expect(world.push.fcm[0]).toMatchObject({
      token: 'f'.repeat(40),
      android: { priority: 'HIGH', ttl: '180s' },
      data: { title: 'Alguien ha visto a Toby' },
    });
  });

  it.each([404, 410])(
    'should forget a browser that answers %d, and email instead',
    async (status) => {
      const owner = await world.person();
      const browser = await world.subscribe(owner);
      const { linked } = await lossOf(owner);
      world.push.refuse(browser.endpoint, { status });
      await queue(linked);

      await world.dispatch();
      await world.dispatch(later(1));

      expect(await session(owner)).toMatchObject({ pushChannel: 'NONE', pushCredential: null });
      expect(await states()).toEqual(['EMAIL SENT', 'PUSH FAILED']);
      expect(world.mails.map((mail) => mail.to)).toEqual([[owner.email]]);
    },
  );

  it('should try again when the service is down, without forgetting the browser', async () => {
    const owner = await world.person();
    const browser = await world.subscribe(owner);
    const { confirmed } = await lossOf(owner);
    world.push.refuse(browser.endpoint, { status: 503 });
    await queue(confirmed);

    await world.dispatch();
    world.push.accept(browser.endpoint);
    await world.dispatch(later(5));

    expect(await states()).toEqual(['PUSH SENT']);
    expect(await session(owner)).toMatchObject({ pushChannel: 'WEB_PUSH' });
    expect(world.logs.join('')).not.toContain(browser.endpoint);
  });
});

describe('pushing to the Android app', () => {
  const registered = async (token: string) => {
    const owner = await world.person();
    await subscribeTo(owner, { channel: 'FCM', credential: { token } }).expect(204);
    return owner;
  };

  it('should ask for one access token and use it again', async () => {
    const tokens = world.push.counts.tokens;
    const owner = await registered('g'.repeat(40));
    const { linked, confirmed } = await lossOf(owner);
    await queue(linked);
    await queue(confirmed);

    await world.dispatch();

    expect(world.push.fcm).toHaveLength(2);
    expect(world.push.counts.tokens).toBeLessThanOrEqual(tokens + 1);
  });

  it('should say which kind each message is, and collapse only what may be replaced', async () => {
    const owner = await registered('k'.repeat(40));
    const { linked, confirmed } = await lossOf(owner);
    await queue(linked);
    await queue(confirmed);

    await world.dispatch();

    const sent = (kind: string) => world.push.fcm.find((message) => message.data.kind === kind)!;
    expect(world.push.fcm).toHaveLength(2);
    // Firebase keeps only four collapse keys for a device that is off.
    expect(sent('urgent').android).not.toHaveProperty('collapse_key');
    expect(sent('updates').android.collapse_key).toMatch(/^[\w-]{32}$/);
  });

  it('should keep for a device that is off only the last word on a sighting', async () => {
    const owner = await registered('s'.repeat(40));
    const { confirmed } = await lossOf(owner);
    await queue(confirmed);
    await world.dispatch();
    await queue({ ...confirmed, key: 'SIGHTING_CONFIRMATION_REVERTED', params: {} });
    await world.dispatch(new Date(Date.now() + 60_000));

    const [first, second] = world.push.fcm;
    expect(second!.android.collapse_key).toBe(first!.android.collapse_key);
    expect(second!.data.tag).not.toBe(first!.data.tag);
  });

  it('should forget a registration that Firebase no longer knows', async () => {
    const owner = await registered('h'.repeat(40));
    const { linked } = await lossOf(owner);
    world.push.refuse('h'.repeat(40), {
      status: 404,
      body: { error: { details: [{ errorCode: 'UNREGISTERED' }] } },
    });
    await queue(linked);

    await world.dispatch();

    expect(await session(owner)).toMatchObject({ pushChannel: 'NONE' });
  });

  it('should keep a registration after any other refusal', async () => {
    const owner = await registered('i'.repeat(40));
    const { confirmed } = await lossOf(owner);
    world.push.refuse('i'.repeat(40), { status: 500 });
    await queue(confirmed);

    await world.dispatch();

    expect(await session(owner)).toMatchObject({ pushChannel: 'FCM' });
    expect(await states()).toEqual(['PUSH PENDING']);
  });
});

describe('acknowledging a push', () => {
  const sent = async () => {
    const owner = await world.person();
    const browser = await world.subscribe(owner);
    const { linked } = await lossOf(owner);
    await queue(linked);
    await world.dispatch();
    const message = browser.read(world.push.web.at(-1)!.body);
    return { owner, ...message } as { owner: Person; notificationId: string; token: string };
  };

  it('should record the delivery and send no email', async () => {
    const { notificationId, token } = await sent();

    await acknowledge(notificationId, token);
    await world.dispatch(later(10));

    expect(await states()).toEqual(['PUSH DELIVERED']);
    expect(world.mails).toEqual([]);
  });

  it('should send the email after three minutes without one, once', async () => {
    await sent();

    await world.dispatch(later(2));
    expect(world.mails).toEqual([]);
    await world.dispatch(later(4));
    await world.dispatch(later(30));

    expect(world.mails).toHaveLength(1);
    expect(await states()).toEqual(['EMAIL SENT', 'PUSH SENT']);
  });

  it('should count nothing that comes after the wait', async () => {
    const { notificationId, token } = await sent();

    await world.prisma.notification.updateMany({ data: { fallbackDueAt: new Date() } });
    await acknowledge(notificationId, token);
    await world.dispatch(later(1));

    expect(world.mails).toHaveLength(1);
    expect((await rows()).map((row) => row.deliveredAt)).toEqual([null, null]);
  });

  it.each([
    ['a made up one', (token: string) => `${token.split('.')[0]}.${'A'.repeat(43)}`],
    ['one with no session', () => 'nonsense'],
  ])('should not believe %s', async (_case, forge) => {
    const { notificationId, token } = await sent();

    await acknowledge(notificationId, forge(token));
    await world.dispatch(later(4));

    expect(world.mails).toHaveLength(1);
  });

  it('should not take the token of one message or one device for another', async () => {
    const first = await sent();
    const second = await sent();

    await acknowledge(second.notificationId, first.token);
    await acknowledge(first.notificationId, second.token);
    await world.dispatch(later(4));

    expect(world.mails).toHaveLength(2);
  });

  it('should not take a token once the device has subscribed again', async () => {
    const { owner, notificationId, token } = await sent();
    await world.subscribe(owner);

    await acknowledge(notificationId, token);
    await world.dispatch(later(4));

    expect(world.mails).toHaveLength(1);
  });
});

describe('the account of the Firebase project', () => {
  it('should be read from its file, without quoting it when it is wrong', async () => {
    const folder = await mkdtemp(join(tmpdir(), 'push-'));
    const path = join(folder, 'account.json');
    const { privateKey } = generateKeyPairSync('rsa', {
      modulusLength: 2048,
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    });
    const account = {
      project_id: 'a-project',
      client_email: 'push@a-project.example.test',
      private_key: privateKey,
      token_uri: 'https://oauth2.googleapis.com/token',
    };

    await writeFile(path, JSON.stringify(account));
    expect(parsePushConfig({ FCM_CREDENTIALS_FILE: path }).fcm).toMatchObject({
      projectId: 'a-project',
      apiUrl: 'https://fcm.googleapis.com',
    });

    await writeFile(path, JSON.stringify({ ...account, client_email: 'nobody' }));
    expect(() => parsePushConfig({ FCM_CREDENTIALS_FILE: path })).toThrow(
      new Error('Invalid environment variable: FCM_CREDENTIALS_FILE'),
    );
    await rm(folder, { recursive: true });
  });
});
