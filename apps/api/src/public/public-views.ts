// What people without an account see of closed reports and of adoptions. Every field
// is listed one by one: nothing stored reaches a response by being added to a table.
import type { PublicLostReport, PublicShelterAnimal } from '@huellas/shared';
import type { PhotoStorage } from '../common/ports/photo-storage.port.js';
import { chipLast4, codeOf, publicPhoto } from '../common/views/public-fields.js';
import { openPublicReport } from '../common/views/public-report.js';
import type { ReportRow } from '../common/views/public-report.js';
import type { Prisma } from '../generated/prisma/client.js';

export const ADOPTABLE_ANIMAL = {
  shortCode: { select: { code: true } },
  photos: { orderBy: { position: 'asc' } },
  shelter: { include: { verification: { select: { status: true } } } },
} as const satisfies Prisma.AnimalInclude;
export type AnimalRow = Prisma.AnimalGetPayload<{ include: typeof ADOPTABLE_ANIMAL }>;

/** `visibility` is what `isReportPublic` says about the report. */
export function toPublicLostReport(
  report: ReportRow,
  visibility: 'FULL' | 'CLOSED_NOTICE',
  storage: PhotoStorage,
): PublicLostReport {
  if (visibility === 'FULL') return openPublicReport(report, storage);
  return {
    code: codeOf(report.shortCode),
    state: report.closeReason === 'FOUND' ? 'CLOSED_FOUND' : 'CLOSED_OTHER',
    name: report.name,
  };
}

export function toAdoptableAnimal(
  animal: AnimalRow,
  status: PublicShelterAnimal['status'],
  storage: PhotoStorage,
): PublicShelterAnimal {
  return {
    code: codeOf(animal.shortCode),
    status,
    name: animal.name,
    species: animal.species,
    colors: animal.colors,
    breedKey: animal.breedKey,
    size: animal.size,
    sex: animal.sex,
    coatLength: animal.coatLength,
    collar: animal.collar,
    collarColor: animal.collarColor,
    marks: animal.marks,
    marksNote: animal.marksNote,
    approxAgeMonths: animal.approxAgeMonths,
    neutered: animal.neutered,
    temperament: animal.temperament,
    adoptionRequirements: animal.adoptionRequirements,
    chipLast4: chipLast4(animal.chipNumber),
    photos: animal.photos.map((photo) => publicPhoto(photo, storage)),
  };
}
