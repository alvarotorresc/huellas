// Ninety days without news put a report away, with a single message that says how
// to bring it back.
import { Injectable } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import { eachDue } from '../clocks/each-due.js';
import { ClockProvider } from '../common/ports/clock.port.js';
import type { Clock } from '../common/ports/clock.port.js';
import { PrismaService } from '../database/prisma.service.js';
import { ReportArchiving } from './report-archiving.js';
import { dueArchives, lockReport } from './report-deadlines.js';

@ClockProvider()
@Injectable()
export class ReportArchiveClock implements Clock {
  constructor(
    private readonly prisma: PrismaService,
    private readonly logger: PinoLogger,
    private readonly archiving: ReportArchiving,
  ) {}

  async run(now: Date): Promise<void> {
    const due = await dueArchives(this.prisma, now);
    await eachDue(this.prisma, this.logger, due, async (tx, id) => {
      await lockReport(tx, id);
      // Renewed or closed while this was waiting.
      if ((await dueArchives(tx, now, id)).length === 0) return;
      await this.archiving.archive(
        tx,
        await tx.lostReport.findUniqueOrThrow({ where: { id } }),
        now,
      );
    });
  }
}
