// The pages that a link, a poster or a code leads to. Whatever is not public
// answers exactly like something that never existed.
import {
  appConfig,
  isReportPublic,
  isShelterPublic,
  isSightingPublic,
  parseCode,
} from '@huellas/shared';
import type { CodeLookup, PublicLostReport, PublicSighting } from '@huellas/shared';
import { Inject, Injectable } from '@nestjs/common';
import { AppError } from '../common/app-error.js';
import { PHOTO_STORAGE } from '../common/ports/photo-storage.port.js';
import type { PhotoStorage } from '../common/ports/photo-storage.port.js';
import { PrismaService } from '../database/prisma.service.js';
import { PUBLIC_REPORT } from '../common/views/public-report.js';
import {
  PUBLIC_SIGHTING,
  shelterInput,
  toPublicSighting,
} from '../common/views/public-sighting.js';
import { ADOPTABLE_ANIMAL, toAdoptableAnimal, toPublicLostReport } from './public-views.js';

export const notAvailable = () => new AppError('NOT_AVAILABLE', 404);

/** The code of a printed or dictated address, without its prefix. */
export function codeFrom(input: string): string {
  const code = parseCode(input, appConfig.codePrefix);
  if (!code) throw notAvailable();
  return code;
}

@Injectable()
export class PublicPagesService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(PHOTO_STORAGE) private readonly storage: PhotoStorage,
  ) {}

  async lostReport(input: string): Promise<PublicLostReport> {
    const report = await this.prisma.lostReport.findFirst({
      where: { shortCode: { code: codeFrom(input) } },
      include: PUBLIC_REPORT,
    });
    const visibility = report && isReportPublic(report, new Date());
    if (!report || !visibility) throw notAvailable();
    return toPublicLostReport(report, visibility, this.storage);
  }

  /** A code of a report, or of an animal that is lost or offered for adoption. */
  async byCode(input: string): Promise<CodeLookup> {
    const found = await this.prisma.shortCode.findUnique({
      where: { code: codeFrom(input) },
      include: {
        animal: {
          include: {
            ...ADOPTABLE_ANIMAL,
            reports: { where: { status: 'OPEN' }, include: PUBLIC_REPORT },
          },
        },
      },
    });
    if (!found) throw notAvailable();
    if (found.lostReportId) return { kind: 'report', report: await this.lostReport(input) };

    const animal = found.animal;
    const [open] = animal?.reports ?? [];
    if (open && isReportPublic(open, new Date()) === 'FULL') {
      return { kind: 'report', report: toPublicLostReport(open, 'FULL', this.storage) };
    }
    const status = animal?.status;
    const offered = status === 'ADOPTION_AVAILABLE' || status === 'ADOPTION_RESERVED';
    if (!animal?.shelter || animal.anonymizedAt || !offered) throw notAvailable();
    if (!isShelterPublic(shelterInput(animal.shelter))) throw notAvailable();
    const { id, name } = animal.shelter;
    return {
      kind: 'adoption',
      animal: toAdoptableAnimal(animal, status, this.storage),
      shelter: { id, name },
    };
  }

  /** Listed while it is live; closed and archived ones only open from their address. */
  async sighting(id: string): Promise<PublicSighting> {
    const sighting = await this.prisma.sighting.findUnique({
      where: { id },
      include: PUBLIC_SIGHTING,
    });
    const shelter = sighting?.shelter ? shelterInput(sighting.shelter) : undefined;
    if (!sighting || !isSightingPublic(sighting, shelter)) throw notAvailable();
    return toPublicSighting(sighting, this.storage);
  }
}
