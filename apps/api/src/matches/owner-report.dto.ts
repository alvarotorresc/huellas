// The report as its owner reads it, which is what adding fields to it answers.
import { appConfig, formatCode, PUBLIC_RADIUS_METERS } from '@huellas/shared';
import type { OwnerLostReport } from '@huellas/shared';
import { toPhotoDto } from '../common/photos/photo-dto.js';
import type { PhotoStorage } from '../common/ports/photo-storage.port.js';
import type { MatchStatus, Prisma } from '../generated/prisma/client.js';
import { madridDay } from '../common/days.js';

export const REPORT_WITH_HISTORY = {
  shortCode: { select: { code: true } },
  photos: { orderBy: { position: 'asc' } },
  matches: { select: { status: true } },
} as const satisfies Prisma.LostReportInclude;

export type ReportWithHistory = Prisma.LostReportGetPayload<{
  include: typeof REPORT_WITH_HISTORY;
}>;

function point(lat: number | null, lng: number | null) {
  return lat === null || lng === null ? null : { lat, lng };
}

const isoOrNull = (moment: Date | null) => moment?.toISOString() ?? null;

export function toOwnerLostReport(
  report: ReportWithHistory,
  storage: PhotoStorage,
): OwnerLostReport {
  const zone = point(report.publicLat, report.publicLng);
  const count = (status: MatchStatus) =>
    report.matches.filter((match) => match.status === status).length;

  return {
    id: report.id,
    animalId: report.animalId,
    code: report.shortCode ? formatCode(report.shortCode.code, appConfig.codePrefix) : null,
    status: report.status,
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
    chipNumber: report.chipNumber,
    photos: report.photos.map((photo) => toPhotoDto(photo, storage, { signed: true })),
    lostAt: isoOrNull(report.lostAt),
    areaLabel: report.areaLabel,
    location: zone && { ...zone, radiusMeters: PUBLIC_RADIUS_METERS },
    exactLocation: point(report.exactLat, report.exactLng),
    locationSource: report.locationSource,
    hasPhone: report.ownerPhoneCiphertext !== null,
    publishedAt: isoOrNull(report.publishedAt),
    publishedOn: report.publishedAt ? madridDay(report.publishedAt) : null,
    closedAt: isoOrNull(report.closedAt),
    closeReason: report.closeReason,
    archivedAt: isoOrNull(report.archivedAt),
    reminderCount: report.reminderCount,
    matchCounts: {
      pending: count('PENDING'),
      accepted: count('ACCEPTED'),
      unsure: count('UNSURE'),
    },
  };
}
