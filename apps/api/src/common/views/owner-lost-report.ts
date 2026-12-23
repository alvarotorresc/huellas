// How a report is read by its owner, whether it was asked for or changed by taking
// something from a sighting. Every field is listed one by one.
import { appConfig, formatCode, PUBLIC_RADIUS_METERS } from '@huellas/shared';
import type { OwnerLostReport } from '@huellas/shared';
import { madridDay } from '../days.js';
import { toPhotoDto } from '../photos/photo-dto.js';
import type { PhotoStorage } from '../ports/photo-storage.port.js';
import type { Prisma } from '../../generated/prisma/client.js';

export const OWNER_REPORT = {
  shortCode: { select: { code: true } },
  photos: { orderBy: { position: 'asc' } },
  matches: { select: { status: true } },
} as const satisfies Prisma.LostReportInclude;

export type OwnedReport = Prisma.LostReportGetPayload<{ include: typeof OWNER_REPORT }>;

export function toOwnerLostReport(report: OwnedReport, storage: PhotoStorage): OwnerLostReport {
  const { publicLat, publicLng, exactLat, exactLng, publishedAt } = report;
  const count = (status: string) =>
    report.matches.filter((match) => match.status === status).length;

  return {
    id: report.id,
    animalId: report.animalId,
    code: report.shortCode ? formatCode(report.shortCode.code, appConfig.codePrefix) : null,
    status: report.status,
    species: report.species,
    name: report.name,
    breedKey: report.breedKey,
    size: report.size,
    sex: report.sex,
    colors: report.colors,
    coatLength: report.coatLength,
    collar: report.collar,
    collarColor: report.collarColor,
    marks: report.marks,
    marksNote: report.marksNote,
    chipNumber: report.chipNumber,
    photos: report.photos.map((photo) => toPhotoDto(photo, storage, { signed: true })),
    lostAt: report.lostAt?.toISOString() ?? null,
    areaLabel: report.areaLabel,
    location:
      publicLat === null || publicLng === null
        ? null
        : { lat: publicLat, lng: publicLng, radiusMeters: PUBLIC_RADIUS_METERS },
    exactLocation: exactLat === null || exactLng === null ? null : { lat: exactLat, lng: exactLng },
    locationSource: report.locationSource,
    hasPhone: report.ownerPhoneCiphertext !== null,
    publishedAt: publishedAt?.toISOString() ?? null,
    publishedOn: publishedAt ? madridDay(publishedAt) : null,
    closedAt: report.closedAt?.toISOString() ?? null,
    closeReason: report.closeReason,
    archivedAt: report.archivedAt?.toISOString() ?? null,
    reminderCount: report.reminderCount,
    matchCounts: {
      pending: count('PENDING'),
      accepted: count('ACCEPTED'),
      unsure: count('UNSURE'),
    },
  };
}
