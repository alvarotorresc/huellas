import { Injectable } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import { ClockProvider } from '../common/ports/clock.port.js';
import type { Clock } from '../common/ports/clock.port.js';
import type { Tx } from '../common/ports/tx.js';
import { PrismaService } from '../database/prisma.service.js';
import { SuggestionsService } from './suggestions.service.js';

/** Nobody is waiting here, so there is room to finish what a publication could not. */
const TIMEOUT_MS = 60_000;

/** Scores what ran out of time when it was published or edited. */
@ClockProvider()
@Injectable()
export class PendingMatchingClock implements Clock {
  constructor(
    private readonly prisma: PrismaService,
    private readonly suggestions: SuggestionsService,
    private readonly logger: PinoLogger,
  ) {}

  async run(now: Date): Promise<void> {
    const waiting = { where: { matchingPendingAt: { lte: now } }, select: { id: true } };

    for (const { id } of await this.prisma.lostReport.findMany(waiting)) {
      await this.finish({ lostReportId: id }, async (tx) => {
        await this.suggestions.scoreReport(tx, id);
        await tx.lostReport.update({ where: { id }, data: { matchingPendingAt: null } });
      });
    }
    for (const { id } of await this.prisma.sighting.findMany(waiting)) {
      await this.finish({ sightingId: id }, async (tx) => {
        await this.suggestions.scoreSighting(tx, id);
        await tx.sighting.update({ where: { id }, data: { matchingPendingAt: null } });
      });
    }
  }

  /** One that fails stays pending and does not stop the others. */
  private async finish(target: object, work: (tx: Tx) => Promise<void>): Promise<void> {
    try {
      await this.prisma.$transaction(work, { timeout: TIMEOUT_MS });
    } catch (error) {
      this.logger.error({ ...target, err: error }, 'Scoring left for the next run');
    }
  }
}
