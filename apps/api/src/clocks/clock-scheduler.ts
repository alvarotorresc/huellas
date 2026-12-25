import { Injectable } from '@nestjs/common';
import { DiscoveryService } from '@nestjs/core';
import { PinoLogger } from 'nestjs-pino';
import { ClockProvider } from '../common/ports/clock.port.js';
import type { Clock } from '../common/ports/clock.port.js';
import { PrismaService } from '../database/prisma.service.js';

/** A clock still running by then loses its lock, so that another process is not held back. */
const RUN_TIMEOUT_MS = 30 * 60 * 1000;

export interface ClockRound {
  clock: string;
  /** `skipped` when another process was running it. */
  outcome: 'ran' | 'skipped' | 'failed';
}

/**
 * Runs every clock the modules registered. Nothing is remembered between rounds: each
 * clock decides from what is stored, so whatever fell due while the API was stopped is
 * done on the next one.
 */
@Injectable()
export class ClockScheduler {
  constructor(
    private readonly prisma: PrismaService,
    private readonly discovery: DiscoveryService,
    private readonly logger: PinoLogger,
  ) {}

  /** Every clock once, one after another. One that fails does not stop the others. */
  async runAll(now = new Date(), signal?: AbortSignal): Promise<ClockRound[]> {
    const rounds: ClockRound[] = [];
    for (const provider of this.discovery.getProviders({ metadataKey: ClockProvider.KEY })) {
      if (signal?.aborted) break;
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
