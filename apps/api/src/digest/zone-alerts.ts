import { Injectable } from '@nestjs/common';
import { ZoneFanout } from '../zones/zone-fanout.js';
import { ZoneDelivery } from './zone-delivery.js';

/** Who is listening to what was published, and what is due for each of them. */
@Injectable()
export class ZoneAlerts {
  constructor(
    private readonly fanout: ZoneFanout,
    private readonly delivery: ZoneDelivery,
  ) {}

  async run(now?: Date): Promise<void> {
    await this.fanout.run();
    await this.delivery.run(now ?? new Date());
  }
}
