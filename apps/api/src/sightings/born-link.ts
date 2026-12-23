// Whether a sighting sent from the page of a report is linked to it from the start,
// decided by the matching rules of the shared package.
import { canBeBornLinked, hardFilters, scoreMatch } from '@huellas/shared';
import type { CreatedSighting, ScoreResult, Subject } from '@huellas/shared';
import type { LostReport, Sighting } from '../generated/prisma/client.js';

type Described = Pick<
  LostReport,
  | 'species'
  | 'colors'
  | 'size'
  | 'sex'
  | 'coatLength'
  | 'breedKey'
  | 'collar'
  | 'collarColor'
  | 'marks'
  | 'chipNumber'
  | 'exactLat'
  | 'exactLng'
  | 'locationSource'
>;

/** An open report and a sighting just written always have a time and a place. */
function subject(row: Described, at: Date, noMarksSeen: boolean): Subject {
  return {
    species: row.species,
    colors: row.colors,
    size: row.size,
    sex: row.sex,
    coatLength: row.coatLength,
    breedKey: row.breedKey,
    collar: row.collar,
    collarColor: row.collarColor,
    marks: row.marks,
    noMarksSeen,
    chipNumber: row.chipNumber,
    at,
    point: { lat: row.exactLat!, lng: row.exactLng! },
    fromAddress: row.locationSource === 'ADDRESS',
  };
}

export type NotLinkedReason = NonNullable<CreatedSighting['notLinkedReason']>;

export function judgeBornLink(
  report: LostReport,
  sighting: Sighting,
): { result: ScoreResult; notLinkedReason: NotLinkedReason | null } {
  const lost = subject(report, report.lostAt!, false);
  const seen = subject(sighting, sighting.occurredAt, sighting.noMarksSeen);
  const result = scoreMatch(lost, seen);
  const failures = hardFilters(lost, seen);
  // Without a score there was nothing to compare, which is not the same as little
  // resemblance: whoever wrote from the page of the report already said which it is.
  const linked =
    failures.length === 0 && (result.score === null || canBeBornLinked(failures, result));

  return { result, notLinkedReason: linked ? null : (failures[0] ?? 'LOW_SCORE') };
}
