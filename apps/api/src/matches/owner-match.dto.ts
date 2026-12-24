// What the owner of a report reads about a match. Every field is listed: a
// contact, an exact point or a distance in meters has nowhere to travel in.
import { compareCandidates, hardFilters, matchDistance } from '@huellas/shared';
import type { OwnerMatch, ScoreResult } from '@huellas/shared';
import type { PhotoStorage } from '../common/ports/photo-storage.port.js';
import { toPublicSighting } from '../common/views/public-sighting.js';
import { explanationOf } from '../matching/match-alerts.js';
import { reportSubject, sightingSubject } from '../matching/subjects.js';
import type { MatchInContext } from './match-access.js';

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

/** Where the question about the contact stands. A yes leaves nothing to say. */
function contactRequestOf({ contactRequest }: MatchInContext): OwnerMatch['contactRequest'] {
  if (!contactRequest || contactRequest.status === 'GRANTED') return undefined;
  if (contactRequest.status === 'DECLINED') return { state: 'DECLINED', expiresAt: null };
  if (contactRequest.status === 'REVIEW') return { state: 'UNDER_REVIEW', expiresAt: null };
  if (contactRequest.expiresAt <= new Date()) return { state: 'NO_ANSWER', expiresAt: null };
  return { state: 'WAITING', expiresAt: contactRequest.expiresAt.toISOString() };
}

export function toOwnerMatch(match: MatchInContext, storage: PhotoStorage): OwnerMatch {
  const contactRequest = contactRequestOf(match);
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
    ...(contactRequest && { contactRequest }),
    ...(match.shelterClaim && { shelterClaim: { state: match.shelterClaim.status } }),
  };
}

function asCandidate(match: MatchInContext) {
  const lost = reportSubject(match.lostReport);
  const seen = sightingSubject(match.sighting);
  return {
    id: match.sighting.id,
    // Ordering only reads the number and the chip of a result.
    result: { score: match.score, chip: explanationOf(match)?.chip ?? null } as ScoreResult,
    inCustody: match.sighting.inCustody,
    occurredAt: match.sighting.occurredAt,
    distanceMeters: lost && seen ? matchDistance(lost, seen) : Infinity,
  };
}

/** Most alike first, then whoever has the animal, the latest and the nearest, never at random. */
export function byRelevance(a: MatchInContext, b: MatchInContext): number {
  return compareCandidates(asCandidate(a), asCandidate(b));
}
