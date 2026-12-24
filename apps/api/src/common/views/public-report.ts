// An open report as anybody sees it: on its page, and in the list somebody who saw
// an animal chooses from. Every field is listed one by one.
import type { OpenPublicLostReport } from '@huellas/shared';
import type { Prisma } from '../../generated/prisma/client.js';
import { madridDay } from '../days.js';
import type { PhotoStorage } from '../ports/photo-storage.port.js';
import { chipLast4, codeOf, publicPhoto, zoneOf } from './public-fields.js';

export const PUBLIC_REPORT = {
  shortCode: { select: { code: true } },
  photos: { orderBy: { position: 'asc' } },
} as const satisfies Prisma.LostReportInclude;

export type ReportRow = Prisma.LostReportGetPayload<{ include: typeof PUBLIC_REPORT }>;

export function openPublicReport(report: ReportRow, storage: PhotoStorage): OpenPublicLostReport {
  return {
    // Open reports have a code, a place and both dates.
    code: codeOf(report.shortCode),
    state: 'OPEN',
    name: report.name,
    species: report.species,
    colors: report.colors,
    breedKey: report.breedKey,
    size: report.size,
    sex: report.sex,
    coatLength: report.coatLength,
    collar: report.collar,
    collarColor: report.collarColor,
    marks: report.marks,
    marksNote: report.marksNote,
    chipLast4: chipLast4(report.chipNumber),
    photos: report.photos.map((photo) => publicPhoto(photo, storage)),
    location: zoneOf(report)!,
    areaLabel: report.areaLabel,
    lostAt: report.lostAt!.toISOString(),
    publishedOn: madridDay(report.publishedAt!),
    hasPhone: report.ownerPhoneCiphertext !== null,
  };
}
