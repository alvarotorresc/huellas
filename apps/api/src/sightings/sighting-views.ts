// How this module shows things. Every field is listed one by one, so that nothing
// stored reaches a response by being added to a table.
import {
  appConfig,
  EDITABLE_WHEN_CONFIRMED,
  formatCode,
  keepsSightingAlive,
} from '@huellas/shared';
import type { AuthorSighting } from '@huellas/shared';
import { dayAfter } from '../clocks/deadlines.js';
import { sightingFacts } from '../common/views/public-sighting.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { Contact } from './sighting-contact.js';
import { ANSWER_DAYS } from './sighting-deadlines.js';
import { EDITABLE_FIELDS, EXPIRY_DAYS } from './sighting-rules.js';
import type { SightingPhotos } from './sighting-photos.js';

export const AUTHOR_SIGHTING = {
  contact: true,
  photos: true,
  matches: {
    include: { lostReport: { include: { shortCode: true } } },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  },
} as const satisfies Prisma.SightingInclude;

export type SightingWithAll = Prisma.SightingGetPayload<{ include: typeof AUTHOR_SIGHTING }>;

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
  // Once asked, what is left is the time to answer.
  if (sighting.custodyCheckSentAt) return dayAfter(sighting.custodyCheckSentAt, ANSWER_DAYS);
  const days = EXPIRY_DAYS[sighting.inCustody ? 'inCustody' : 'seen'];
  return dayAfter(sighting.expiryAnchorAt, days);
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
  const { exactLat, exactLng } = sighting;

  return {
    ...sightingFacts(sighting),
    // Only a withdrawn sighting hides its photo, which its author may still see.
    photo: photo ? photos.view(photo, { signed: sighting.status === 'WITHDRAWN' }) : null,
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
