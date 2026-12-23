// How this module shows things. Every field is listed one by one, so that nothing
// stored reaches a response by being added to a table.
import {
  appConfig,
  EDITABLE_WHEN_CONFIRMED,
  formatCode,
  keepsSightingAlive,
  PUBLIC_RADIUS_METERS,
} from '@huellas/shared';
import type { AuthorSighting, OpenPublicLostReport, PublicZone } from '@huellas/shared';
import { madridDay } from '../common/days.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { Contact } from './sighting-contact.js';
import { EDITABLE_FIELDS, EXPIRY_DAYS } from './sighting-rules.js';
import type { SightingPhotos } from './sighting-photos.js';

const DAY_MS = 24 * 60 * 60 * 1000;

export const AUTHOR_SIGHTING = {
  contact: true,
  photos: true,
  matches: {
    include: { lostReport: { include: { shortCode: true } } },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  },
} as const satisfies Prisma.SightingInclude;

export type SightingWithAll = Prisma.SightingGetPayload<{ include: typeof AUTHOR_SIGHTING }>;

export const CANDIDATE_REPORT = {
  shortCode: true,
  photos: { orderBy: { position: 'asc' } },
} as const satisfies Prisma.LostReportInclude;

export type CandidateReport = Prisma.LostReportGetPayload<{ include: typeof CANDIDATE_REPORT }>;

const zone = (lat: number, lng: number): PublicZone => ({
  lat,
  lng,
  radiusMeters: PUBLIC_RADIUS_METERS,
});

const lastFour = (chip: string | null) => chip?.slice(-4) ?? null;

/** The public view of an open report: what a finder is shown to choose from. */
export function candidateReportView(
  report: CandidateReport,
  photos: SightingPhotos,
): OpenPublicLostReport {
  return {
    // Open reports have a code, a place and both dates.
    code: formatCode(report.shortCode!.code, appConfig.codePrefix),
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
    chipLast4: lastFour(report.chipNumber),
    photos: report.photos.map((photo) => photos.view(photo, { signed: false })),
    location: zone(report.publicLat!, report.publicLng!),
    areaLabel: report.areaLabel,
    lostAt: report.lostAt!.toISOString(),
    publishedOn: madridDay(report.publishedAt!),
    hasPhone: report.ownerPhoneCiphertext !== null,
  };
}

/** The reports its author said it is, without what their owners decided. */
function linksOf(sighting: SightingWithAll) {
  return sighting.matches
    .filter(
      (match) =>
        match.endorsedBySighterAt !== null ||
        match.origin === 'PROPOSED_BY_SIGHTER' ||
        match.origin === 'LINKED_FROM_PUBLIC_PAGE',
    )
    .filter((match) => match.lostReport.shortCode && !match.lostReport.anonymizedAt)
    .map((match) => ({
      reportCode: formatCode(match.lostReport.shortCode!.code, appConfig.codePrefix),
      reportName: match.lostReport.name,
    }));
}

/** `null` while something keeps it from expiring. */
function expiresOn(sighting: SightingWithAll): string | null {
  const kept = sighting.matches.some(
    (match) => match.lostReport.status === 'OPEN' && keepsSightingAlive(match),
  );
  if (sighting.status !== 'ACTIVE' || kept) return null;
  const days = EXPIRY_DAYS[sighting.inCustody ? 'inCustody' : 'seen'];
  return madridDay(new Date(sighting.expiryAnchorAt.getTime() + days * DAY_MS));
}

function editableFields(sighting: SightingWithAll): string[] {
  if (sighting.status === 'ACTIVE') {
    // The species cannot change once the sighting has been compared with a report.
    const compared = sighting.matches.length > 0;
    return EDITABLE_FIELDS.filter((field) => field !== 'species' || !compared);
  }
  return sighting.status === 'CONFIRMED' ? [...EDITABLE_WHEN_CONFIRMED] : [];
}

/** A sighting as its author sees it, their own contact included. */
export function authorView(
  sighting: SightingWithAll,
  contact: Contact | null,
  photos: SightingPhotos,
): AuthorSighting {
  const [photo] = sighting.photos;
  const { exactLat, exactLng, publicLat, publicLng } = sighting;

  return {
    id: sighting.id,
    status: sighting.status,
    inCustody: sighting.inCustody,
    species: sighting.species,
    colors: sighting.colors,
    breedKey: sighting.breedKey,
    size: sighting.size,
    sex: sighting.sex,
    coatLength: sighting.coatLength,
    collar: sighting.collar,
    collarColor: sighting.collarColor,
    marks: sighting.marks,
    marksNote: sighting.marksNote,
    noMarksSeen: sighting.noMarksSeen,
    comment: sighting.comment,
    chipLast4: lastFour(sighting.chipNumber),
    occurredAt: sighting.occurredAt.toISOString(),
    publishedOn: madridDay(sighting.publishedAt),
    // Only a withdrawn sighting hides its photo, which its author may still see.
    photo: photo ? photos.view(photo, { signed: sighting.status === 'WITHDRAWN' }) : null,
    location: publicLat === null || publicLng === null ? null : zone(publicLat, publicLng),
    areaLabel: sighting.areaLabel,
    // Sightings of a shelter are not managed by whoever reported them.
    shelter: null,
    adoptedVia: null,
    exactLocation: exactLat === null || exactLng === null ? null : { lat: exactLat, lng: exactLng },
    locationSource: sighting.locationSource,
    currentLocation: sighting.currentLocation,
    chipNumber: sighting.chipNumber,
    contact,
    editableFields: editableFields(sighting),
    publishedAt: sighting.publishedAt.toISOString(),
    expiresOn: expiresOn(sighting),
    links: linksOf(sighting),
  };
}
