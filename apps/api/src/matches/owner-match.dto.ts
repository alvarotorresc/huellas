// What the owner of a report reads about a match. Every field is listed: a
// contact, an exact point or a distance in meters has nowhere to travel in.
import {
  compareCandidates,
  hardFilters,
  matchDistance,
  PUBLIC_RADIUS_METERS,
} from '@huellas/shared';
import type { OwnerMatch, PublicSighting, ScoreResult } from '@huellas/shared';
import { toPhotoDto } from '../common/photos/photo-dto.js';
import type { PhotoStorage } from '../common/ports/photo-storage.port.js';
import { explanationOf } from '../matching/match-alerts.js';
import { reportSubject, sightingSubject } from '../matching/subjects.js';
import type { MatchInContext, SeenSighting } from './match-access.js';
import { madridDay } from '../common/days.js';

export function toPublicSighting(sighting: SeenSighting, storage: PhotoStorage): PublicSighting {
  const { shelter, publicLat, publicLng } = sighting;
  const [photo] = sighting.photos;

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
    chipLast4: sighting.chipNumber?.slice(-4) ?? null,
    occurredAt: sighting.occurredAt.toISOString(),
    publishedOn: madridDay(sighting.publishedAt),
    photo: photo ? toPhotoDto(photo, storage, { signed: false }) : null,
    location:
      publicLat === null || publicLng === null
        ? null
        : { lat: publicLat, lng: publicLng, radiusMeters: PUBLIC_RADIUS_METERS },
    areaLabel: sighting.areaLabel,
    shelter: shelter ? { id: shelter.id, name: shelter.name } : null,
    adoptedVia:
      shelter && sighting.closeCause === 'ADOPTED'
        ? {
            shelterName: shelter.name,
            publicPhone: shelter.publicPhone,
            publicEmail: shelter.publicEmail,
          }
        : null,
  };
}

/** Which of the two rules that an owner may overrule the pair does not pass. */
function fitOf({ lostReport, sighting }: MatchInContext): OwnerMatch['fit'] {
  const lost = reportSubject(lostReport);
  const seen = sightingSubject(sighting);
  const failures = lost && seen ? hardFilters(lost, seen) : [];
  return {
    outOfTime: failures.includes('BEFORE_LOSS'),
    outOfRange: failures.includes('TOO_FAR'),
  };
}

export function toOwnerMatch(match: MatchInContext, storage: PhotoStorage): OwnerMatch {
  const stored = explanationOf(match);
  let explanation: OwnerMatch['explanation'] = null;
  if (stored) {
    const { minimal, matched, partial, mismatched, distanceBand, timeBand } = stored;
    explanation = { minimal, matched, partial, mismatched, distanceBand, timeBand };
  }

  return {
    id: match.id,
    origin: match.origin,
    status: match.status,
    score: match.score,
    explanation,
    chip: stored?.chip ?? null,
    fit: fitOf(match),
    createdAt: match.createdAt.toISOString(),
    sighting: toPublicSighting(match.sighting, storage),
    blockedByAnotherReport: match.status === 'BLOCKED',
  };
}

function asCandidate(match: MatchInContext) {
  const lost = reportSubject(match.lostReport);
  const seen = sightingSubject(match.sighting);
  return {
    // Ordering only reads the number and the chip of a result.
    result: { score: match.score, chip: explanationOf(match)?.chip ?? null } as ScoreResult,
    inCustody: match.sighting.inCustody,
    occurredAt: match.sighting.occurredAt,
    distanceMeters: lost && seen ? matchDistance(lost, seen) : Infinity,
  };
}

/** Most alike first, then whoever has the animal, the latest and the nearest. */
export function byRelevance(a: MatchInContext, b: MatchInContext): number {
  return compareCandidates(asCandidate(a), asCandidate(b));
}
