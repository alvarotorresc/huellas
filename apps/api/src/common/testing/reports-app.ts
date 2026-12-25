// The application for the tests of reports and public pages: real accounts and a
// real database, with doubles for what belongs to other modules (matching, matches
// and delivery of notifications) and for the files of the photos.
import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { Global, Module } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { vi } from 'vitest';
import { AppModule } from '../../app.module.js';
import { Client } from '../../auth/testing/app.js';
import type { Harness, Session } from '../../auth/testing/app.js';
import { CHALLENGE_SECRETS } from '../../auth/challenge-secrets.js';
import type { ChallengeSecrets } from '../../auth/challenge-secrets.js';
import { AUTH_CONFIG, parseAuthConfig } from '../../auth/config.js';
import { EMAIL_CHANGE_NOTICE } from '../../auth/email-change.service.js';
import { CAPTCHA_CONFIG } from '../../captcha/captcha.service.js';
import { parseEnv } from '../../config/env.js';
import { configureApp } from '../../create-app.js';
import { PrismaService } from '../../database/prisma.service.js';
import { JobsModule } from '../../jobs/jobs.module.js';
import { NotificationsModule } from '../../notifications/notifications.module.js';
import { fakePhotos } from '../../animals/testing/fake-photos.js';
import { MATCH_PORT } from '../ports/match.port.js';
import type { MatchPort } from '../ports/match.port.js';
import { MATCHING_PORT } from '../ports/matching.port.js';
import type { MatchingPort } from '../ports/matching.port.js';
import { NOTIFICATION_PORT } from '../ports/notification.port.js';
import type { NotificationPort, NotificationRequest } from '../ports/notification.port.js';

export interface ReportsApp extends Harness {
  /** Messages queued, and dedupe keys cancelled. */
  cancelled: string[];
  /** Reports asked to be scored. `fail` makes the next ones throw. */
  scoring: { reports: string[]; fail: boolean };
}

export interface ReportsAppOptions {
  env?: Record<string, string>;
  /** Queue through the real outbox, to check that it accepts what is asked of it. */
  realNotifications?: boolean;
}

export async function createReportsApp({
  env = {},
  realNotifications = false,
}: ReportsAppOptions = {}): Promise<ReportsApp> {
  vi.stubEnv('TRUSTED_PROXY_HOPS', '1');
  for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value);

  const outbox: NotificationRequest[] = [];
  const cancelled: string[] = [];
  const logs: string[] = [];
  const scoring = { reports: [] as string[], fail: false };

  const notifications: NotificationPort = {
    notify: (_tx, message) => {
      outbox.push(message);
      return Promise.resolve();
    },
    cancel: (_tx, key) => {
      cancelled.push(key);
      return Promise.resolve();
    },
  };
  const matching: MatchingPort = {
    onSighting: () => Promise.resolve(),
    onReport: (_tx, reportId) => {
      if (scoring.fail) return Promise.reject(new Error('matching is down'));
      scoring.reports.push(reportId);
      return Promise.resolve();
    },
  };
  const matches: MatchPort = {
    close: async (tx, lostReportId) => {
      await tx.match.updateMany({
        where: { lostReportId },
        data: { status: 'CLOSED', statusBeforeBlock: null },
      });
    },
    block: () => Promise.resolve(),
    endorse: () => Promise.resolve(),
    release: async (tx, sightingId) => {
      await tx.sighting.update({
        where: { id: sightingId },
        data: { status: 'ACTIVE', closedAt: null, closeCause: null },
      });
    },
  };

  const doubles: [symbol, unknown][] = [
    [MATCHING_PORT, matching],
    [MATCH_PORT, matches],
  ];
  if (!realNotifications) {
    doubles.push(
      [NOTIFICATION_PORT, notifications],
      [EMAIL_CHANGE_NOTICE, { notifyPrevious: () => Promise.resolve() }],
    );
  }

  @Global()
  @Module({
    providers: doubles.map(([provide, useValue]) => ({ provide, useValue })),
    exports: doubles.map(([provide]) => provide),
  })
  class Doubles {}

  @Module({})
  class NoJobs {}

  const parsed = parseEnv({
    NODE_ENV: 'test',
    DATABASE_URL: process.env.DATABASE_URL,
    CORS_ORIGINS: 'http://localhost:3100',
  });
  let builder = Test.createTestingModule({
    imports: [AppModule.forRoot(parsed, { write: (line: string) => logs.push(line) }), Doubles],
  });
  if (!realNotifications) {
    builder = builder.overrideModule(NotificationsModule).useModule(Doubles);
    // Its work is to send the messages that are doubles here.
    builder = builder.overrideModule(JobsModule).useModule(NoJobs);
  }
  builder
    .overrideProvider(AUTH_CONFIG)
    .useValue(parseAuthConfig({}))
    .overrideProvider(CAPTCHA_CONFIG)
    .useValue({ minCounter: 1, maxCounter: 20, ttlSeconds: 60 });
  // Also replaces the real implementations of the other modules, once they exist.
  for (const [token, value] of [...doubles, ...fakePhotos.overrides]) {
    builder.overrideProvider(token).useValue(value);
  }

  const module = await builder.compile();
  const app = module.createNestApplication<NestExpressApplication>({ bufferLogs: true });
  configureApp(app, parsed);
  await app.listen(0);
  vi.unstubAllEnvs();

  const prisma = app.get(PrismaService);
  const secrets = app.get<ChallengeSecrets>(CHALLENGE_SECRETS);
  const harness: ReportsApp = {
    app,
    prisma,
    logs,
    outbox,
    cancelled,
    scoring,
    notices: [],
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

/** A signed-in person, with a client that is always them. */
export async function newPerson(harness: ReportsApp) {
  const client = harness.client();
  const session: Session = await client.signIn(`person-${randomUUID()}@example.test`);
  const as = <T extends { auth(token: string, options: { type: 'bearer' }): T }>(request: T) =>
    request.auth(session.token, { type: 'bearer' });
  return { client, session, userId: session.userId, as };
}
export type Person = Awaited<ReturnType<typeof newPerson>>;
