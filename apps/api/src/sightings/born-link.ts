// Whether a sighting sent from the page of a report is linked to it from the start,
// decided by the matching rules of the shared package.
import { canBeBornLinked, hardFilters, scoreMatch } from '@huellas/shared';
import type { CreatedSighting, ScoreResult } from '@huellas/shared';
import type { LostReport, Sighting } from '../generated/prisma/client.js';
import { reportSubject, sightingSubject } from '../matching/subjects.js';

export type NotLinkedReason = NonNullable<CreatedSighting['notLinkedReason']>;

export function judgeBornLink(
  report: LostReport,
  sighting: Sighting,
): { result: ScoreResult; notLinkedReason: NotLinkedReason | null } {
  // An open report and a sighting just written always have a time and a place.
  const lost = reportSubject(report)!;
  const seen = sightingSubject(sighting)!;
  const result = scoreMatch(lost, seen);
  const failures = hardFilters(lost, seen);
  // Without a score there was nothing to compare, which is not the same as little
  // resemblance: whoever wrote from the page of the report already said which it is.
  const linked =
    failures.length === 0 && (result.score === null || canBeBornLinked(failures, result));

  return { result, notLinkedReason: linked ? null : (failures[0] ?? 'LOW_SCORE') };
}
