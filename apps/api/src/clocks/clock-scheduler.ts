import { Inject, Injectable } from '@nestjs/common';
import type { OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { DiscoveryService } from '@nestjs/core';
import { PinoLogger } from 'nestjs-pino';
import { ClockProvider } from '../common/ports/clock.port.js';
import type { Clock } from '../common/ports/clock.port.js';
import { ENV } from '../config/env.js';
import type { Env } from '../config/env.js';
import { PrismaService } from '../database/prisma.service.js';

export const CLOCK_INTERVAL_MS = 15 * 60 * 1000;
/** A clock still running by then loses its lock, so that another process is not held back. */
const RUN_TIMEOUT_MS = 30 * 60 * 1000;

export interface ClockRound {
  clock: string;
  /** `skipped` when another process was running it. */
  outcome: 'ran' | 'skipped' | 'failed';
}

/**
 * Runs every clock the modules registered, when the API starts and every quarter of
 * an hour. Nothing is remembered between rounds: each clock decides from what is
 * stored, so whatever fell due while the API was stopped is done on the next one.
 */
@Injectable()
export class ClockScheduler implements OnApplicationBootstrap, OnModuleDestroy {
  private timer: NodeJS.Timeout | undefined;
  private running: Promise<unknown> | undefined;
  private stopping = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly discovery: DiscoveryService,
    private readonly logger: PinoLogger,
    @Inject(ENV) private readonly env: Env,
  ) {}

  onApplicationBootstrap(): void {
    // Tests say when the clocks run.
    if (this.env.NODE_ENV === 'test') return;
    void this.tick();
    this.timer = setInterval(() => void this.tick(), CLOCK_INTERVAL_MS);
    this.timer.unref();
  }

  /** Finishes the clock that is running; the rest wait for the next start. */
  async onModuleDestroy(): Promise<void> {
    this.stopping = true;
    clearInterval(this.timer);
    await this.running;
  }

  /** One round of the timer. A round still running is not started twice. */
  async tick(): Promise<void> {
    if (this.running) return;
    this.running = this.runAll();
    try {
      await this.running;
    } finally {
      this.running = undefined;
    }
  }

  /** Every clock once, one after another. One that fails does not stop the others. */
  async runAll(now = new Date()): Promise<ClockRound[]> {
    const rounds: ClockRound[] = [];
    for (const provider of this.discovery.getProviders({ metadataKey: ClockProvider.KEY })) {
      if (this.stopping) break;
      rounds.push(await this.run(String(provider.name), provider.instance as Clock, now));
    }
    return rounds;
  }

  /**
   * The lock lives as long as its transaction, which does nothing else: the clock
   * writes through connections of its own. A process that dies lets go of it.
   */
  private async run(name: string, clock: Clock, now: Date): Promise<ClockRound> {
    const started = Date.now();
    const round = (outcome: ClockRound['outcome']) => ({ clock: name, outcome });
    const took = () => Date.now() - started;
    try {
      const ran = await this.prisma.$transaction(
        async (tx) => {
          const [lock] = await tx.$queryRaw<[{ free: boolean }]>`
            SELECT pg_try_advisory_xact_lock(hashtextextended(${`clock:${name}`}, 0)) AS free`;
          if (lock.free) await clock.run(now);
          return lock.free;
        },
        { timeout: RUN_TIMEOUT_MS },
      );
      const done = round(ran ? 'ran' : 'skipped');
      this.logger.info({ ...done, durationMs: took() }, 'Clock round');
      return done;
    } catch (error) {
      const failed = round('failed');
      this.logger.error({ ...failed, durationMs: took(), err: error }, 'Clock round');
      return failed;
    }
  }
}
