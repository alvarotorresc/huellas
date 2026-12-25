// The application with the modules of others replaced by doubles, and the few
// things every account test does: ask for a code, read it and sign in.
import 'reflect-metadata';
import { randomInt, randomUUID } from 'node:crypto';
import { Global, Module } from '@nestjs/common';
import type { Type } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { solveChallenge } from 'altcha-lib';
import type { Challenge } from 'altcha-lib';
import { deriveKey } from 'altcha-lib/algorithms/sha';
import request from 'supertest';
import { vi } from 'vitest';
import { AppModule } from '../../app.module.js';
import { CAPTCHA_CONFIG } from '../../captcha/captcha.service.js';
import { NOTIFICATION_PORT } from '../../common/ports/notification.port.js';
import type { NotificationRequest } from '../../common/ports/notification.port.js';
import { parseEnv } from '../../config/env.js';
import { configureApp } from '../../create-app.js';
import { PrismaService } from '../../database/prisma.service.js';
import type { AuthChallengeKind } from '../../generated/prisma/client.js';
import { MAILER } from '../../mail/mailer.js';
import type { Email } from '../../mail/mailer.js';
import { JobsModule } from '../../jobs/jobs.module.js';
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
  /** What the device keeps to be recognised as one that has signed in before. */
  deviceKey: string;
}

/** A visitor with an address of its own, so that limits do not mix between tests. */
export class Client {
  /** The request each address is waiting for a code from, as a screen remembers it. */
  private readonly requests = new Map<string, string>();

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
    return this.post('/api/v1/auth/code')
      .send({ email, ...body })
      .expect((response) => {
        const { data } = response.body as { data?: { requestId: string } };
        if (data) this.requests.set(email.trim().toLowerCase(), data.requestId);
      });
  }

  /** The identifier the last request for `email` of this client answered with. */
  requestId(email: string): string {
    // A client that never asked has nothing to show: it can only make one up.
    return this.requests.get(email.trim().toLowerCase()) ?? randomUUID();
  }

  verifyCode(email: string, code: string, body: object = {}) {
    return this.post('/api/v1/auth/code/verify').send({
      email,
      code,
      requestId: this.requestId(email),
      platform: 'ANDROID',
      timeZone: 'Europe/Madrid',
      ...body,
    });
  }

  /** Signs in as an app does. The account is made beforehand, out of any limit. */
  async signIn(email = uniqueEmail()): Promise<Session> {
    await this.harness.prisma.user.upsert({ where: { email }, create: { email }, update: {} });
    await this.requestCode(email).expect(202);
    // The one of this request: with the clock stopped, several are equally recent.
    const code = await this.harness.secretFor(email, 'LOGIN_CODE', this.requestId(email));
    const response = await this.verifyCode(email, code).expect(200);
    const { data } = response.body as {
      data: { token: string; deviceKey: string; me: { id: string } };
    };
    return { token: data.token, deviceKey: data.deviceKey, userId: data.me.id, email };
  }

  /** What the captcha widget would send. */
  async solveCaptcha(): Promise<string> {
    const response = await this.get('/api/v1/captcha/challenge').expect(200);
    const { data: challenge } = response.body as { data: Challenge };
    const solution = await solveChallenge({ challenge, deriveKey });
    return Buffer.from(JSON.stringify({ challenge, solution })).toString('base64');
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
  secretFor(email: string, kind: AuthChallengeKind, requestId?: string): Promise<string>;
  client(address?: string): Client;
  close(): Promise<void>;
}

export interface AccountHarness extends Harness {
  /** Emails sent at once, without going through the outbox. */
  mails: Email[];
}

export async function createHarness(
  options: { auth?: Partial<AuthConfig>; modules?: Type[]; trustedHops?: number } = {},
): Promise<AccountHarness> {
  vi.stubEnv('TRUSTED_PROXY_HOPS', String(options.trustedHops ?? 1));
  const env = parseEnv({
    NODE_ENV: 'test',
    DATABASE_URL: process.env.DATABASE_URL,
    CORS_ORIGINS: WEB_URL,
  });
  const logs: string[] = [];
  const outbox: NotificationRequest[] = [];
  const notices: string[] = [];
  const mails: Email[] = [];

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

  @Module({})
  class NoJobs {}

  const module = await Test.createTestingModule({
    imports: [
      AppModule.forRoot(env, {
        write: (line: string) => {
          if (line.includes('"level":50')) process.stderr.write('DBG ' + line);
          logs.push(line);
        },
      }),
      ...(options.modules ?? []),
    ],
  })
    .overrideModule(NotificationsModule)
    .useModule(Doubles)
    // Its work is to send the messages that are doubles here.
    .overrideModule(JobsModule)
    .useModule(NoJobs)
    .overrideProvider(AUTH_CONFIG)
    // Every file shares one database, and so one daily ration of email.
    .useValue({ ...parseAuthConfig({}), dailyEmails: 1_000_000, ...options.auth })
    .overrideProvider(MAILER)
    .useValue({
      send: (email: Email) => {
        mails.push(email);
        return Promise.resolve();
      },
    })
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
  const harness: AccountHarness = {
    app,
    prisma,
    logs,
    outbox,
    notices,
    mails,
    async secretFor(email, kind, requestId) {
      const challenge = await prisma.authChallenge.findFirstOrThrow({
        where: { email, kind, id: requestId },
        // While the clock is stopped a spent one is as recent as the live one.
        orderBy: [{ createdAt: 'desc' }, { consumedAt: { sort: 'desc', nulls: 'first' } }],
      });
      return secrets.secretFor(challenge);
    },
    client: (address) => new Client(harness, address),
    close: () => app.close(),
  };
  return harness;
}
