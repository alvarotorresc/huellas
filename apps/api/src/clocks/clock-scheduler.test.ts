import { Injectable, Module } from '@nestjs/common';
import type { DiscoveryService } from '@nestjs/core';
import type { PinoLogger } from 'nestjs-pino';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createTestApp } from '../../test/app.js';
import type { TestApp } from '../../test/app.js';
import { ClockProvider } from '../common/ports/clock.port.js';
import type { Clock } from '../common/ports/clock.port.js';
import type { PrismaService } from '../database/prisma.service.js';
import { createIsolatedDatabase } from '../crypto/testing/isolated-database.js';
import type { IsolatedDatabase } from '../crypto/testing/isolated-database.js';
import { CLOCK_INTERVAL_MS, ClockScheduler } from './clock-scheduler.js';

/** Every time the sample clock ran, in either application, and what holds it. */
const runs: Date[] = [];
let hold: Promise<void> | undefined;
let fail = false;

@ClockProvider()
@Injectable()
class SampleClock implements Clock {
  async run(now: Date): Promise<void> {
    runs.push(now);
    await hold;
  }
}

@ClockProvider()
@Injectable()
class BrokenClock implements Clock {
  run(): Promise<void> {
    return fail ? Promise.reject(new Error('broken on purpose')) : Promise.resolve();
  }
}

@Module({ providers: [BrokenClock, SampleClock] })
class SampleClocksModule {}

let database: IsolatedDatabase;
let first: TestApp;
let second: TestApp;

const start = () =>
  createTestApp({ env: { DATABASE_URL: database.url }, imports: [{ module: SampleClocksModule }] });
const scheduler = (test: TestApp) => test.app.get(ClockScheduler);
const outcomes = async (test: TestApp, now?: Date) =>
  Object.fromEntries(
    (await scheduler(test).runAll(now)).map(({ clock, outcome }) => [clock, outcome]),
  );

beforeAll(async () => {
  database = await createIsolatedDatabase('clocks');
  first = await start();
  second = await start();
});

afterEach(() => {
  runs.length = 0;
  hold = undefined;
  fail = false;
});

afterAll(async () => {
  await first.app.close();
  await second.app.close();
  await database.drop();
});

describe('the clock scheduler', () => {
  it('should run the clocks of every module with the time of the round', async () => {
    const now = new Date('2027-01-01T10:00:00Z');

    const rounds = await outcomes(first, now);

    expect(rounds).toMatchObject({
      SampleClock: 'ran',
      BrokenClock: 'ran',
      PendingMatchingClock: 'ran',
      OrphanPhotosClock: 'ran',
    });
    expect(runs).toEqual([now]);
  });

  it('should leave a clock alone while another process is running it', async () => {
    let release = () => {};
    hold = new Promise((resolve) => {
      release = resolve;
    });
    const running = outcomes(first);
    await vi.waitFor(() => expect(runs).toHaveLength(1));

    const meanwhile = await outcomes(second);
    release();

    expect(meanwhile.SampleClock).toBe('skipped');
    expect((await running).SampleClock).toBe('ran');
    expect(runs).toHaveLength(1);
    hold = undefined;
    expect((await outcomes(second)).SampleClock).toBe('ran');
  });

  it('should carry on past a clock that fails, and write every round down', async () => {
    fail = true;

    const rounds = await outcomes(first);

    expect(rounds).toMatchObject({ BrokenClock: 'failed', SampleClock: 'ran' });
    const written = first.logs.map((line) => JSON.parse(line) as Record<string, unknown>);
    expect(written).toContainEqual(
      expect.objectContaining({ clock: 'SampleClock', outcome: 'ran', msg: 'Clock round' }),
    );
    expect(written).toContainEqual(
      expect.objectContaining({ clock: 'BrokenClock', outcome: 'failed', msg: 'Clock round' }),
    );
  });

  it('should not start a timer in tests', () => {
    const timers = vi.spyOn(globalThis, 'setInterval');

    scheduler(first).onApplicationBootstrap();

    expect(timers).not.toHaveBeenCalled();
    timers.mockRestore();
  });
});

describe('the timer of the clocks', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('should run at once, then on each interval, and stop after the clock in progress', async () => {
    vi.useFakeTimers();
    let release = () => {};
    let slow: Promise<void> | undefined = undefined;
    const run = vi.fn(() => slow ?? Promise.resolve());
    const lock = { $queryRaw: () => Promise.resolve([{ free: true }]) };
    const prisma = { $transaction: (work: (tx: typeof lock) => unknown) => work(lock) };
    const discovery = {
      getProviders: () => [
        { name: 'one', instance: { run } },
        { name: 'two', instance: { run } },
      ],
    };
    const clocks = new ClockScheduler(
      prisma as unknown as PrismaService,
      discovery as unknown as DiscoveryService,
      { info: () => {}, error: () => {} } as unknown as PinoLogger,
      { NODE_ENV: 'development' } as never,
    );

    clocks.onApplicationBootstrap();
    await vi.advanceTimersByTimeAsync(0);
    expect(run).toHaveBeenCalledTimes(2);

    slow = new Promise((resolve) => {
      release = resolve;
    });
    await vi.advanceTimersByTimeAsync(CLOCK_INTERVAL_MS);
    // A round still running is not started again.
    await vi.advanceTimersByTimeAsync(CLOCK_INTERVAL_MS);
    expect(run).toHaveBeenCalledTimes(3);

    const stopped = clocks.onModuleDestroy();
    release();
    await stopped;
    await vi.advanceTimersByTimeAsync(CLOCK_INTERVAL_MS);
    expect(run).toHaveBeenCalledTimes(3);
  });
});
