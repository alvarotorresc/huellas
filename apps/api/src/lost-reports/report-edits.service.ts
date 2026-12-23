// Editing a draft or an open report. An open one stays publishable after every
// change.
import { isDeepStrictEqual } from 'node:util';
import type { UpdatedLostReport, UpdateLostReport } from '@huellas/shared';
import { Inject, Injectable } from '@nestjs/common';
import { AppError } from '../common/app-error.js';
import { descriptionOf, editDescription } from '../common/description.js';
import { GEO_QUERIES } from '../common/ports/geo-queries.port.js';
import type { GeoQueries } from '../common/ports/geo-queries.port.js';
import type { Tx } from '../common/ports/tx.js';
import { publicPoint } from '../common/public-point.js';
import { PrismaService } from '../database/prisma.service.js';
import type { LostReport } from '../generated/prisma/client.js';
import { OwnedReports } from './owned-reports.js';
import { assertComplete, assertEditable, assertPossibleLoss } from './report-rules.js';
import { ReportScoring } from './report-scoring.js';

/** Changes that can move which sightings look like the animal. */
const SCORED = [
  'species',
  'breedKey',
  'size',
  'sex',
  'colors',
  'coatLength',
  'collar',
  'collarColor',
  'marks',
  'chipNumber',
  'location',
  'lostAt',
] as const;

@Injectable()
export class ReportEditsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly owned: OwnedReports,
    private readonly scoring: ReportScoring,
    @Inject(GEO_QUERIES) private readonly geo: GeoQueries,
  ) {}

  async update(
    userId: string,
    reportId: string,
    changes: UpdateLostReport,
  ): Promise<UpdatedLostReport> {
    const scored = SCORED.some((field) => changes[field] !== undefined);
    const offerAnimalUpdate = await this.prisma.$transaction(async (tx) => {
      const report = await this.owned.lock(tx, userId, reportId);
      assertEditable(report.status);
      return this.apply(tx, userId, report, changes, scored);
    });
    if (scored) await this.scoring.run(reportId);
    return { ...(await this.owned.get(userId, reportId)), offerAnimalUpdate };
  }

  /** Writes the changes and tells whether the profile of the animal now differs. */
  private async apply(
    tx: Tx,
    userId: string,
    report: LostReport,
    changes: UpdateLostReport,
    scored: boolean,
  ): Promise<boolean> {
    const { location, areaLabel, lostAt, ...traits } = changes;
    const description = editDescription(descriptionOf(report), traits);
    // Matches are between animals of one species: correcting it means starting over.
    if (
      description.species !== report.species &&
      (await tx.match.count({ where: { lostReportId: report.id } })) > 0
    ) {
      throw new AppError('SPECIES_LOCKED', 409);
    }
    if (lostAt) assertPossibleLoss(new Date(lostAt), report.publishedAt);

    const updated = await tx.lostReport.update({
      where: { id: report.id },
      data: {
        ...description,
        ...(location && (await this.placeOf(tx, report, location))),
        areaLabel,
        lostAt: lostAt && new Date(lostAt),
        ...(scored && { matchingPendingAt: new Date() }),
      },
    });
    if (report.status === 'OPEN') {
      assertComplete(updated, await tx.photo.count({ where: { lostReportId: report.id } }));
    }

    const animal = await tx.animal.findFirst({
      where: { id: report.animalId, anonymizedAt: null, owners: { some: { userId } } },
    });
    return (
      animal !== null &&
      (Object.keys(traits) as (keyof typeof traits)[]).some(
        (field) => !isDeepStrictEqual(animal[field], description[field]),
      )
    );
  }

  /** The published zone only moves when the point does. */
  private async placeOf(
    tx: Tx,
    report: LostReport,
    { lat, lng, source }: NonNullable<UpdateLostReport['location']>,
  ) {
    if (lat === report.exactLat && lng === report.exactLng) return { locationSource: source };

    const country = await this.geo.countryAt(tx, { lat, lng });
    // A draft can be anywhere: publishing is what has to be inside a country.
    if (!country && report.status === 'OPEN') throw new AppError('OUTSIDE_ACTIVE_COUNTRY', 400);
    const zone = publicPoint({ lat, lng });
    return {
      exactLat: lat,
      exactLng: lng,
      publicLat: zone.lat,
      publicLng: zone.lng,
      locationSource: source,
      countryCode: country ?? report.countryCode,
    };
  }
}
