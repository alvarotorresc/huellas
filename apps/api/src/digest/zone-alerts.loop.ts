import { Injectable } from '@nestjs/common';
import type { OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { Inject } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import { ENV } from '../config/env.js';
import type { Env } from '../config/env.js';
import { ZoneFanout } from '../zones/zone-fanout.js';
import { ZoneDelivery } from './zone-delivery.js';

export const ZONE_ALERT_INTERVAL_MS = 10_000;

/** Every few seconds: who is listening to what was published, and what is due. */
@Injectable()
export class ZoneAlertLoop implements OnApplicationBootstrap, OnModuleDestroy {
  private timer: NodeJS.Timeout | undefined;
  private running: Promise<unknown> | undefined;

  constructor(
    private readonly fanout: ZoneFanout,
    private readonly delivery: ZoneDelivery,
    private readonly logger: PinoLogger,
    @Inject(ENV) private readonly env: Env,
  ) {}

  onApplicationBootstrap(): void {
    // Tests say when to run.
    if (this.env.NODE_ENV === 'test') return;
    this.timer = setInterval(() => void this.tick(), ZONE_ALERT_INTERVAL_MS);
    this.timer.unref();
  }

  async onModuleDestroy(): Promise<void> {
    clearInterval(this.timer);
    await this.running;
  }

  /** One round of the timer. A round still running is not started twice. */
  async tick(): Promise<void> {
    if (this.running) return;
    this.running = this.run().catch((error: unknown) => {
      this.logger.error({ err: error }, 'Zone alerts could not be delivered');
    });
    try {
      await this.running;
    } finally {
      this.running = undefined;
    }
  }

  async run(now?: Date): Promise<void> {
    await this.fanout.run();
    await this.delivery.run(now ?? new Date());
  }
}
