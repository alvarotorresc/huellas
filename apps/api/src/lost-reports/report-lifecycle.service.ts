// Publishing and closing. Both can be asked twice, by a double tap or by a retry,
// and happen once.
import { publicPoint } from '@huellas/shared';
import type { CloseLostReport, OwnerLostReport } from '@huellas/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { PinoLogger } from 'nestjs-pino';
import { takeAllowance } from '../common/allowance.js';
import { AppError } from '../common/app-error.js';
import { copyPhotos } from '../common/photos/photo-rows.js';
import { ANIMAL_PORT } from '../common/ports/animal.port.js';
import type { AnimalPort } from '../common/ports/animal.port.js';
import { GEO_QUERIES } from '../common/ports/geo-queries.port.js';
import type { GeoQueries } from '../common/ports/geo-queries.port.js';
import { SHORT_CODE_PORT } from '../common/ports/short-code.port.js';
import type { ShortCodePort } from '../common/ports/short-code.port.js';
import type { Tx } from '../common/ports/tx.js';
import { PrismaService } from '../database/prisma.service.js';
import type { LostReport } from '../generated/prisma/client.js';
import { IdempotencyService } from '../idempotency/index.js';
import { GEOCODER } from '../public/geocoder.js';
import type { Geocoder } from '../public/geocoder.js';
import { LIMITS, RateLimitService } from '../rate-limit/index.js';
import { OwnedReports } from './owned-reports.js';
import { ReportEnding } from './report-ending.js';
import { assertComplete, assertPossibleLoss, lockAnimalRow } from './report-rules.js';
import { ReportScoring } from './report-scoring.js';

@Injectable()
export class ReportLifecycleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly idempotency: IdempotencyService,
    private readonly rates: RateLimitService,
    private readonly owned: OwnedReports,
    private readonly ending: ReportEnding,
    private readonly scoring: ReportScoring,
    @Inject(GEO_QUERIES) private readonly geo: GeoQueries,
    @Inject(SHORT_CODE_PORT) private readonly codes: ShortCodePort,
    @Inject(ANIMAL_PORT) private readonly animals: AnimalPort,
    @Inject(GEOCODER) private readonly geocoder: Geocoder,
    private readonly logger: PinoLogger,
  ) {}

  /** Publishing an open report again changes nothing and costs nothing. */
  async publish(
    request: Request,
    userId: string,
    reportId: string,
    key: string,
  ): Promise<OwnerLostReport> {
    const current = await this.owned.get(userId, reportId);
    if (current.status === 'OPEN') return current;

    const hits = await takeAllowance(this.rates, this.logger, request, [
      { rule: LIMITS.reportPerAccount, subject: userId },
    ]);
    // Placed with the location of the phone, it has no town to name in the message
    // to the neighbours. Only the published zone is asked about, never the place.
    const area =
      current.areaLabel || !current.exactLocation
        ? null
        : await this.geocoder.areaAt(publicPoint(current.exactLocation));
    let published = false;
    try {
      await this.idempotency.once(
        { scope: `POST /lost-reports/publish:${userId}`, key, body: { reportId } },
        async (tx) => {
          published = await this.open(tx, userId, reportId, area);
          return reportId;
        },
      );
    } finally {
      // Only a publication counts, not a refusal nor a repetition.
      if (!published) await this.rates.forget({ ids: hits });
    }
    if (published) await this.scoring.run(reportId);
    return this.owned.get(userId, reportId);
  }

  async close(
    userId: string,
    reportId: string,
    { reason, resolvingMatchId }: CloseLostReport,
  ): Promise<OwnerLostReport> {
    await this.prisma.$transaction(async (tx) => {
      const report = await this.owned.lock(tx, userId, reportId);
      // The same answer to a repeated request.
      if (
        report.status === 'CLOSED' &&
        report.closeReason === reason &&
        (resolvingMatchId ?? report.resolvingMatchId) === report.resolvingMatchId
      ) {
        return;
      }
      if (report.status !== 'OPEN') throw new AppError('REPORT_NOT_OPEN', 409);
      if (resolvingMatchId) await this.assertResolving(tx, reportId, resolvingMatchId);

      await this.ending.close(tx, report, reason, 'OWNER', resolvingMatchId);
      if (resolvingMatchId) {
        await tx.lostReport.update({ where: { id: reportId }, data: { resolvingMatchId } });
      }
    });
    return this.owned.get(userId, reportId);
  }

  /** `false` when it was already open. */
  private async open(
    tx: Tx,
    userId: string,
    reportId: string,
    area: string | null,
  ): Promise<boolean> {
    const report = await this.owned.lock(tx, userId, reportId);
    if (report.status === 'OPEN') return false;
    if (report.status !== 'DRAFT') throw new AppError('INVALID_TRANSITION', 409);
    await lockAnimalRow(tx, report.animalId);

    assertComplete(report, await tx.photo.count({ where: { lostReportId: reportId } }));
    const publishedAt = new Date();
    assertPossibleLoss(report.lostAt!, publishedAt);
    const country = await this.geo.countryAt(tx, {
      lat: report.exactLat!,
      lng: report.exactLng!,
    });
    if (!country) throw new AppError('OUTSIDE_ACTIVE_COUNTRY', 400);

    const open = await tx.lostReport.findFirst({
      where: { animalId: report.animalId, status: 'OPEN' },
      select: { id: true },
    });
    if (open) throw new AppError('ANIMAL_HAS_OPEN_REPORT', 409, { reportId: open.id });

    await tx.lostReport.update({
      where: { id: reportId },
      data: {
        status: 'OPEN',
        publishedAt,
        countryCode: country,
        matchingPendingAt: publishedAt,
        ...(!report.areaLabel && area && { areaLabel: area }),
      },
    });
    await this.keepPhotos(tx, report);
    await this.codes.assign(tx, { lostReportId: reportId });
    const animal = await tx.animal.findUniqueOrThrow({ where: { id: report.animalId } });
    if (animal.status !== 'LOST') {
      await this.animals.setStatus(tx, report.animalId, 'LOST', 'OWNER');
    }
    return true;
  }

  /** A profile born with the report keeps its photos, for the next time. */
  private async keepPhotos(tx: Tx, report: LostReport): Promise<void> {
    const { id, animalId, animalBornWithReport } = report;
    if (!animalBornWithReport || (await tx.photo.count({ where: { animalId } })) > 0) return;
    const photos = await tx.photo.findMany({ where: { lostReportId: id } });
    await tx.photo.createMany({
      data: copyPhotos(photos).map((photo) => ({ ...photo, animalId })),
    });
  }

  private async assertResolving(tx: Tx, reportId: string, matchId: string): Promise<void> {
    const match = await tx.match.findFirst({
      where: { id: matchId, lostReportId: reportId, status: 'ACCEPTED' },
      select: { id: true },
    });
    if (!match) {
      throw new AppError('VALIDATION_ERROR', 400, [
        { field: 'resolvingMatchId', code: 'not_accepted' },
      ]);
    }
  }
}
