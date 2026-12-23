// A suspension with an end date is lifted when it arrives. Publishing stops being
// refused at that moment anyway; this keeps the record true.
import { Injectable } from '@nestjs/common';
import { ClockProvider } from '../common/ports/clock.port.js';
import type { Clock } from '../common/ports/clock.port.js';
import { PrismaService } from '../database/prisma.service.js';

@ClockProvider()
@Injectable()
export class SuspensionEndClock implements Clock {
  constructor(private readonly prisma: PrismaService) {}

  async run(now: Date): Promise<void> {
    await this.prisma.$executeRaw`
      UPDATE anonymous_posting_suspensions SET status = 'LIFTED', lifted_at = ends_at
      WHERE status = 'ACTIVE' AND ends_at <= ${now}::timestamptz`;
  }
}
