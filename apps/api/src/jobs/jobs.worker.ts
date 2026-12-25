import { Inject, Injectable } from '@nestjs/common';
import type { OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import { Pool } from 'pg';
import { createWorker, enqueue, fromPg } from 'recado';
import type { Logger, Worker } from 'recado';
import { ClockScheduler } from '../clocks/clock-scheduler.js';
import { ENV } from '../config/env.js';
import type { Env } from '../config/env.js';
import { ZoneAlerts } from '../digest/zone-alerts.js';
import { NotificationDispatcher } from '../notifications/dispatcher.js';
import { PeopleSync } from '../recado/people-sync.js';
import {
  alertZones,
  checkPush,
  forgetPerson,
  runClocks,
  sendMessages,
  syncDevices,
} from './jobs.js';

const CONNECTION_TIMEOUT_MS = 3000;
/** More than a message takes, and less than Docker waits. */
const SHUTDOWN_GRACE_MS = 12_000;
const IN_SPAIN = { timezone: 'Europe/Madrid' };

/**
 * Takes the jobs of the queue. Each kind has a worker of its own, so that a long round
 * of one does not keep the others waiting.
 */
@Injectable()
export class JobsWorker implements OnApplicationBootstrap, OnModuleDestroy {
  private pool: Pool | undefined;
  private workers: Worker[] = [];

  constructor(
    private readonly messages: NotificationDispatcher,
    private readonly zones: ZoneAlerts,
    private readonly clocks: ClockScheduler,
    private readonly people: PeopleSync,
    private readonly logger: PinoLogger,
    @Inject(ENV) private readonly env: Env,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    // Tests say when each thing runs.
    if (this.env.NODE_ENV !== 'test') await this.start();
  }

  async start(): Promise<void> {
    const pool = new Pool({
      connectionString: this.env.DATABASE_URL,
      connectionTimeoutMillis: CONNECTION_TIMEOUT_MS,
      max: 6,
    });
    this.pool = pool;
    const worker = (concurrency: number) => {
      const created = createWorker({
        pool,
        concurrency,
        logger: this.queueLogger(),
        retention: { completedDays: 1 },
        // On the way out nothing new is started, and what is being sent can finish.
        shutdownTimeoutMs: 0,
        shutdownGraceMs: SHUTDOWN_GRACE_MS,
      });
      this.workers.push(created);
      return created;
    };

    // One round at a time, which sends several at once: each holds a connection.
    // The minute is a second chance for whatever a wake-up missed, such as a message
    // that was locked, or one stamped by a clock a moment ahead.
    const messages = worker(1);
    messages.handle(sendMessages, async ({ signal }) => {
      await this.messages.dispatchDue(undefined, signal);
    });
    messages.schedule('messages', '* * * * *', IN_SPAIN, sendMessages);

    const zones = worker(2);
    zones.handle(alertZones, () => this.zones.run());
    zones.schedule('zones', '* * * * *', IN_SPAIN, alertZones);

    const clocks = worker(1);
    clocks.handle(runClocks, async ({ signal }) => {
      await this.clocks.runAll(new Date(), signal);
    });
    clocks.schedule('clocks', '*/15 * * * *', IN_SPAIN, runClocks);

    const service = worker(2);
    service.handle(checkPush, ({ payload }) => this.people.checkPush(payload));
    service.handle(syncDevices, ({ payload }) => this.people.sendDevices(payload.userId));
    service.handle(forgetPerson, ({ payload }) => this.people.forget(payload.userId));

    for (const each of this.workers) await each.start();
    // Whatever fell due while nothing was running does not wait for the next quarter.
    await enqueue(fromPg(pool), runClocks, {}, { dedupeKey: 'start' });
  }

  /** Lets what is running finish; the rest waits in the queue. */
  async onModuleDestroy(): Promise<void> {
    await Promise.all(this.workers.map((worker) => worker.stop()));
    this.workers = [];
    await this.pool?.end();
    this.pool = undefined;
  }

  private queueLogger(): Logger {
    const write =
      (level: 'info' | 'warn' | 'error') =>
      (message: string, { error, ...context }: Record<string, unknown> = {}) =>
        this.logger[level]({ ...context, ...(error !== undefined && { err: error }) }, message);
    return { info: write('info'), warn: write('warn'), error: write('error') };
  }
}
