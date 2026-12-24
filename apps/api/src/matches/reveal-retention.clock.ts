// The record of who read or asked for each contact is kept for two years, to look
// into abuse, and then removed.
import { Injectable } from '@nestjs/common';
import { ClockProvider } from '../common/ports/clock.port.js';
import type { Clock } from '../common/ports/clock.port.js';
import { PrismaService } from '../database/prisma.service.js';

const RETENTION_MONTHS = 24;

@ClockProvider()
@Injectable()
export class RevealRetentionClock implements Clock {
  constructor(private readonly prisma: PrismaService) {}

  async run(now: Date): Promise<void> {
    const limit = new Date(now);
    limit.setUTCMonth(limit.getUTCMonth() - RETENTION_MONTHS);

    await this.prisma.contactReveal.deleteMany({ where: { revealedAt: { lt: limit } } });
    await this.prisma.contactRequest.deleteMany({ where: { createdAt: { lt: limit } } });
  }
}
