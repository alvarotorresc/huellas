// A stored report or sighting, as the matching rules of the shared package read it:
// at its published point. Whatever is worked out from a subject is read by somebody
// other than whoever gave the place, so the real one never goes in.
import type { Subject, Traits } from '@huellas/shared';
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
> & { noMarksSeen?: boolean };

type Located = Pick<LostReport, 'publicLat' | 'publicLng' | 'locationSource'>;

function traitsOf(row: Described): Traits {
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
    noMarksSeen: row.noMarksSeen ?? false,
    chipNumber: row.chipNumber,
  };
}

function subject(row: Described & Located, at: Date | null): Subject | null {
  if (!at || row.publicLat === null || row.publicLng === null) return null;
  return {
    ...traitsOf(row),
    at,
    point: { lat: row.publicLat, lng: row.publicLng },
    fromAddress: row.locationSource === 'ADDRESS',
  };
}

/** `null` while a draft lacks the time or the place, so nothing can be compared. */
export function reportSubject(report: LostReport): Subject | null {
  return subject(report, report.lostAt);
}

/** `null` for a sighting without a place. */
export function sightingSubject(sighting: Sighting): Subject | null {
  return subject(sighting, sighting.occurredAt);
}
