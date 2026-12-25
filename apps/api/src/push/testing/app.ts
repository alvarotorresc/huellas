// The application with its real outbox, dispatcher and push senders, on a database
// of its own. Only the far ends are stand-ins: the push services, the mail and the
// files of the photos. People are made directly, without going through sign-in.
import { randomInt, randomUUID } from 'node:crypto';
import request from 'supertest';
import { vi } from 'vitest';
import { createTestApp } from '../../../test/app.js';
import type { TestApp, TestAppOptions } from '../../../test/app.js';
import { fakePhotos } from '../../animals/testing/fake-photos.js';
import { SessionService } from '../../auth/index.js';
import { createIsolatedDatabase } from '../../crypto/testing/isolated-database.js';
import { PrismaService } from '../../database/prisma.service.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { MAILER } from '../../mail/mailer.js';
import type { Email } from '../../mail/mailer.js';
import { NotificationDispatcher } from '../../notifications/dispatcher.js';
import { PUSH_CONFIG } from '../push.config.js';
import { fakePushServices } from './fake-services.js';
import type { FakePushServices } from './fake-services.js';

type Method = 'get' | 'post' | 'patch' | 'put' | 'delete';

export interface PersonOptions {
  timeZone?: string;
  data?: Partial<Prisma.UserCreateInput>;
}

export interface Person {
  userId: string;
  email: string;
  sessionId: string;
  client: Record<Method, (path: string) => request.Test>;
  as<T extends { auth(token: string, options: { type: 'bearer' }): T }>(test: T): T;
}

export interface PushApp extends TestApp {
  prisma: PrismaService;
  databaseUrl: string;
  push: FakePushServices;
  mails: Email[];
  person(options?: PersonOptions): Promise<Person>;
  /** Subscribes a browser of the fake push service to the session of a person. */
  subscribe(person: Person): Promise<ReturnType<FakePushServices['browser']>>;
  dispatch(at?: Date): Promise<number>;
  close(): Promise<void>;
}

const start = async (
  databaseUrl: string,
  push: FakePushServices,
  mails: Email[],
  options: Pick<TestAppOptions, 'imports' | 'overrides'> = {},
) => {
  vi.stubEnv('TRUSTED_PROXY_HOPS', '1');
  vi.stubEnv('CONTACT_KEYS_FILE', '');
  const test = await createTestApp({
    ...options,
    env: { DATABASE_URL: databaseUrl },
    overrides: [
      ...(options.overrides ?? []),
      [PUSH_CONFIG, push.config],
      [MAILER, { send: (email: Email) => Promise.resolve(void mails.push(email)) }],
      ...fakePhotos.overrides,
    ],
  });
  await test.app.listen(0);
  vi.unstubAllEnvs();
  return test;
};

export async function createPushApp(
  name: string,
  options: Pick<TestAppOptions, 'imports' | 'overrides'> = {},
): Promise<PushApp> {
  const database = await createIsolatedDatabase(name);
  const push = await fakePushServices();
  const mails: Email[] = [];
  const test = await start(database.url, push, mails, options);
  const prisma = test.app.get(PrismaService);
  const sessions = test.app.get(SessionService);

  const world: PushApp = {
    ...test,
    prisma,
    databaseUrl: database.url,
    push,
    mails,

    async person({ timeZone = 'Europe/Madrid', data = {} } = {}) {
      const email = `person-${randomUUID()}@example.test`;
      const { id: userId } = await prisma.user.create({ data: { email, ...data } });
      const { id: sessionId, token } = await sessions.create(prisma, {
        userId,
        platform: 'WEB',
        timeZone,
        locale: 'es',
      });
      const address = `10.${randomInt(256)}.${randomInt(256)}.${randomInt(1, 255)}`;
      const send = (method: Method) => (path: string) =>
        request(test.app.getHttpServer())[method](path).set('X-Forwarded-For', address);
      return {
        userId,
        email,
        sessionId,
        client: {
          get: send('get'),
          post: send('post'),
          patch: send('patch'),
          put: send('put'),
          delete: send('delete'),
        },
        as: (call) => call.auth(token, { type: 'bearer' }),
      };
    },

    async subscribe(person) {
      const browser = push.browser();
      await person
        .as(person.client.put('/api/v1/me/push-subscription'))
        .send(browser.subscription)
        .expect(204);
      return browser;
    },

    dispatch: (at = new Date()) => test.app.get(NotificationDispatcher).dispatchDue(at),

    async close() {
      await test.app.close();
      await push.close();
      await database.drop();
    },
  };
  return world;
}

/** Another process of the same installation, on the same database. */
export async function secondProcess(world: PushApp): Promise<TestApp> {
  return start(world.databaseUrl, world.push, world.mails);
}
