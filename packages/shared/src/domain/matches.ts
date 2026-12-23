import type { MatchOrigin, MatchStatus } from './enums.js';

/**
 * Whether a match keeps its sighting from expiring and drags it along when the
 * report closes. A suggestion that no person has touched does neither.
 */
export function keepsSightingAlive(match: {
  status: MatchStatus;
  origin: MatchOrigin;
  endorsedBySighterAt: Date | null;
}): boolean {
  if (match.status === 'ACCEPTED' || match.status === 'UNSURE') return true;
  if (match.status !== 'PENDING') return false;
  return match.origin !== 'SUGGESTED' || match.endorsedBySighterAt !== null;
}
