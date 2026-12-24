// The share of the reports in deleting an account: the open ones close without
// anybody being told it was good news, the drafts go, and then every report of the
// person loses what points to them.
import { Injectable } from '@nestjs/common';
import { ErasureStepProvider } from '../common/ports/erasure-step.port.js';
import type { ErasureStep } from '../common/ports/erasure-step.port.js';
import type { Tx } from '../common/ports/tx.js';
import { anonymizeReports } from '../common/report-anonymization.js';
import { discardDraft } from './discard-draft.js';
import { ReportEnding } from './report-ending.js';

/** Files of the removed photos go with the clean-up of orphan files, after the commit. */
@ErasureStepProvider()
@Injectable()
export class CloseReportsErasureStep implements ErasureStep {
  readonly order = 20;

  constructor(private readonly ending: ReportEnding) {}

  async erase(tx: Tx, userId: string): Promise<void> {
    await tx.$queryRaw`
      SELECT 1 FROM lost_reports WHERE owner_user_id = ${userId}::uuid ORDER BY id FOR UPDATE`;
    const reports = await tx.lostReport.findMany({
      where: { ownerUserId: userId, status: { in: ['DRAFT', 'OPEN'] } },
      orderBy: { id: 'asc' },
    });

    for (const report of reports) {
      if (report.status === 'DRAFT') await discardDraft(tx, report);
      else await this.ending.close(tx, report, 'OTHER', 'SYSTEM');
    }
  }
}

@ErasureStepProvider()
@Injectable()
export class AnonymizeReportsErasureStep implements ErasureStep {
  readonly order = 30;

  async erase(tx: Tx, userId: string): Promise<void> {
    await anonymizeReports(tx, { ownerUserId: userId });
  }
}
