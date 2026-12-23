// Looks for sightings that may show the animal of a report, after the change to the
// report is committed: a slow or failing search never loses what was published.
import { Inject, Injectable, Optional } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import { MATCHING_PORT } from '../common/ports/matching.port.js';
import type { MatchingPort } from '../common/ports/matching.port.js';
import { PrismaService } from '../database/prisma.service.js';

const TIMEOUT_MS = 2_000;

@Injectable()
export class ReportScoring {
  constructor(
    private readonly prisma: PrismaService,
    private readonly logger: PinoLogger,
    @Optional() @Inject(MATCHING_PORT) private readonly matching?: MatchingPort,
  ) {}

  /** What is left pending stays marked, and a clock picks it up. */
  async run(reportId: string): Promise<void> {
    const { matching } = this;
    if (!matching) return;
    try {
      await this.prisma.$transaction(
        async (tx) => {
          await matching.onReport(tx, reportId);
          await tx.lostReport.update({
            where: { id: reportId },
            data: { matchingPendingAt: null },
          });
        },
        { timeout: TIMEOUT_MS },
      );
    } catch (error) {
      this.logger.warn({ err: error, reportId }, 'Report not scored yet');
    }
  }
}
