// A stored report or sighting, as the matching rules of the shared package read it.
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

type Located = Pick<LostReport, 'exactLat' | 'exactLng' | 'locationSource'>;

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
  if (!at || row.exactLat === null || row.exactLng === null) return null;
  return {
    ...traitsOf(row),
    at,
    point: { lat: row.exactLat, lng: row.exactLng },
    fromAddress: row.locationSource === 'ADDRESS',
  };
}

/** `null` while a draft lacks the time or the place, so nothing can be compared. */
export function reportSubject(report: LostReport): Subject | null {
  return subject(report, report.lostAt);
}

/** `null` once the exact point has been erased with the account of its author. */
export function sightingSubject(sighting: Sighting): Subject | null {
  return subject(sighting, sighting.occurredAt);
}
