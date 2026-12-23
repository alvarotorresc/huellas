// The application with the modules of others replaced by doubles, and the few
// things every account test does: ask for a code, read it and sign in.
import 'reflect-metadata';
import { createCipheriv, createDecipheriv, randomBytes, randomInt, randomUUID } from 'node:crypto';
import { Global, Module } from '@nestjs/common';
import type { Type } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { vi } from 'vitest';
import { AppModule } from '../../app.module.js';
import { CAPTCHA_CONFIG } from '../../captcha/captcha.service.js';
import { CONTACT_CRYPTO } from '../../common/ports/contact-crypto.port.js';
import type { ContactCrypto } from '../../common/ports/contact-crypto.port.js';
import { NOTIFICATION_PORT } from '../../common/ports/notification.port.js';
import type { NotificationRequest } from '../../common/ports/notification.port.js';
import { parseEnv } from '../../config/env.js';
import { CryptoModule } from '../../crypto/crypto.module.js';
import { configureApp } from '../../create-app.js';
import { PrismaService } from '../../database/prisma.service.js';
import type { AuthChallengeKind } from '../../generated/prisma/client.js';
import { NotificationsModule } from '../../notifications/notifications.module.js';
import { CHALLENGE_SECRETS } from '../challenge-secrets.js';
import type { ChallengeSecrets } from '../challenge-secrets.js';
import { AUTH_CONFIG, parseAuthConfig } from '../config.js';
import type { AuthConfig } from '../config.js';
import { EMAIL_CHANGE_NOTICE } from '../email-change.service.js';

export const WEB_URL = 'http://localhost:3100';

export const uniqueEmail = () => `user-${randomUUID()}@example.test`;

const uniqueAddress = () => `10.${randomInt(256)}.${randomInt(256)}.${randomInt(1, 255)}`;

type Method = 'get' | 'post' | 'patch' | 'put' | 'delete';

export interface Session {
  token: string;
  userId: string;
  email: string;
}

/** Authenticated encryption with a throwaway key, bound to its place like the real one. */
function fakeCrypto(): ContactCrypto {
  const key = randomBytes(32);
  return {
    encrypt(plain, aad) {
      const iv = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm', key, iv).setAAD(Buffer.from(aad));
      const data = Buffer.concat([cipher.update(plain), cipher.final()]);
      return {
        data: new Uint8Array(Buffer.concat([iv, cipher.getAuthTag(), data])),
        keyVersion: 1,
      };
    },
    decrypt(sealed, _keyVersion, aad) {
      const data = Buffer.from(sealed);
      const decipher = createDecipheriv('aes-256-gcm', key, data.subarray(0, 12))
        .setAAD(Buffer.from(aad))
        .setAuthTag(data.subarray(12, 28));
      return Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString();
    },
    digest: (email) => email,
  };
}

/** A visitor with an address of its own, so that limits do not mix between tests. */
export class Client {
  constructor(
    private readonly harness: Harness,
    readonly address = uniqueAddress(),
  ) {}

  private send(method: Method, path: string) {
    return request(this.harness.app.getHttpServer())
      [method](path)
      .set('X-Forwarded-For', this.address);
  }

  get = (path: string) => this.send('get', path);
  post = (path: string) => this.send('post', path);
  patch = (path: string) => this.send('patch', path);
  put = (path: string) => this.send('put', path);
  delete = (path: string) => this.send('delete', path);

  requestCode(email: string, body: object = {}) {
    return this.post('/api/v1/auth/code').send({ email, ...body });
  }

  verifyCode(email: string, code: string, body: object = {}) {
    return this.post('/api/v1/auth/code/verify').send({
      email,
      code,
      platform: 'ANDROID',
      timeZone: 'Europe/Madrid',
      ...body,
    });
  }

  /** Signs in as an app does. The account is made beforehand, out of any limit. */
  async signIn(email = uniqueEmail()): Promise<Session> {
    await this.harness.prisma.user.upsert({ where: { email }, create: { email }, update: {} });
    await this.requestCode(email).expect(202);
    const code = await this.harness.secretFor(email, 'LOGIN_CODE');
    const response = await this.verifyCode(email, code).expect(200);
    const { token, me } = (response.body as { data: { token: string; me: { id: string } } }).data;
    return { token, userId: me.id, email };
  }

  async reauthenticate({ token, userId }: Session): Promise<void> {
    await this.post('/api/v1/auth/reauth/code').auth(token, { type: 'bearer' }).expect(202);
    const { email } = await this.harness.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    const code = await this.harness.secretFor(email!, 'REAUTH_CODE');
    await this.post('/api/v1/auth/reauth/verify')
      .auth(token, { type: 'bearer' })
      .send({ code })
      .expect(204);
  }
}

export interface Harness {
  app: NestExpressApplication;
  prisma: PrismaService;
  logs: string[];
  /** What the notification module would have received. */
  outbox: NotificationRequest[];
  /** Previous addresses told about an email change. */
  notices: string[];
  /** The code or link token the email of the latest challenge would carry. */
  secretFor(email: string, kind: AuthChallengeKind): Promise<string>;
  client(address?: string): Client;
  close(): Promise<void>;
}

export async function createHarness(
  options: { auth?: Partial<AuthConfig>; modules?: Type[]; trustedHops?: number } = {},
): Promise<Harness> {
  vi.stubEnv('TRUSTED_PROXY_HOPS', String(options.trustedHops ?? 1));
  const env = parseEnv({
    NODE_ENV: 'test',
    DATABASE_URL: process.env.DATABASE_URL,
    CORS_ORIGINS: WEB_URL,
  });
  const logs: string[] = [];
  const outbox: NotificationRequest[] = [];
  const notices: string[] = [];

  @Global()
  @Module({
    providers: [
      {
        provide: NOTIFICATION_PORT,
        useValue: {
          notify: (_tx: unknown, message: NotificationRequest) => {
            outbox.push(message);
            return Promise.resolve();
          },
          cancel: () => Promise.resolve(),
        },
      },
      {
        provide: EMAIL_CHANGE_NOTICE,
        useValue: {
          notifyPrevious: (_tx: unknown, address: string) => {
            notices.push(address);
            return Promise.resolve();
          },
        },
      },
    ],
    exports: [NOTIFICATION_PORT, EMAIL_CHANGE_NOTICE],
  })
  class Doubles {}

  @Global()
  @Module({
    providers: [{ provide: CONTACT_CRYPTO, useFactory: fakeCrypto }],
    exports: [CONTACT_CRYPTO],
  })
  class FakeCrypto {}

  const module = await Test.createTestingModule({
    imports: [
      AppModule.forRoot(env, { write: (line: string) => logs.push(line) }),
      ...(options.modules ?? []),
    ],
  })
    .overrideModule(NotificationsModule)
    .useModule(Doubles)
    .overrideModule(CryptoModule)
    .useModule(FakeCrypto)
    .overrideProvider(AUTH_CONFIG)
    .useValue({ ...parseAuthConfig({}), ...options.auth })
    // A proof of work that takes no time.
    .overrideProvider(CAPTCHA_CONFIG)
    .useValue({ minCounter: 1, maxCounter: 20, ttlSeconds: 60 })
    .compile();

  const app = module.createNestApplication<NestExpressApplication>({ bufferLogs: true });
  configureApp(app, env);
  // One server for the whole file, so that requests can run at the same time.
  await app.listen(0);
  vi.unstubAllEnvs();

  const prisma = app.get(PrismaService);
  const secrets = app.get<ChallengeSecrets>(CHALLENGE_SECRETS);
  const harness: Harness = {
    app,
    prisma,
    logs,
    outbox,
    notices,
    async secretFor(email, kind) {
      const challenge = await prisma.authChallenge.findFirstOrThrow({
        where: { email, kind },
        orderBy: { createdAt: 'desc' },
      });
      return secrets.secretFor(challenge);
    },
    client: (address) => new Client(harness, address),
    close: () => app.close(),
  };
  return harness;
}
