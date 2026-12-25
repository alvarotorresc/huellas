import { Injectable, Module } from '@nestjs/common';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createTestApp } from '../../test/app.js';
import type { TestApp } from '../../test/app.js';
import { ClockProvider } from '../common/ports/clock.port.js';
import type { Clock } from '../common/ports/clock.port.js';
import { createIsolatedDatabase } from '../crypto/testing/isolated-database.js';
import type { IsolatedDatabase } from '../crypto/testing/isolated-database.js';
import { ClockScheduler } from './clock-scheduler.js';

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

  it('should start no other clock once told to stop', async () => {
    const stop = new AbortController();
    let release = () => {};
    hold = new Promise((resolve) => {
      release = resolve;
    });
    const running = scheduler(first).runAll(new Date(), stop.signal);
    await vi.waitFor(() => expect(runs).toHaveLength(1));

    stop.abort();
    release();

    // The one that was running is the last.
    expect((await running).at(-1)).toEqual({ clock: 'SampleClock', outcome: 'ran' });
  });
});
