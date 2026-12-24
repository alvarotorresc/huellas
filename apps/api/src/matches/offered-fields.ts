import { SUGGESTABLE_FIELDS } from '@levy/shared';
import type { SuggestableField } from '@levy/shared';
import type { LostReport, Sighting } from '../generated/prisma/client.js';

/** What the sighting knows about the animal and the report does not yet. */
export function offeredFields(report: LostReport, sighting: Sighting): SuggestableField[] {
  return SUGGESTABLE_FIELDS.filter((field) => {
    if (field === 'marks') return report.marks.length === 0 && sighting.marks.length > 0;
    // A collar colour only makes sense when there is, or may be, a collar.
    if (field === 'collarColor' && (report.collar ?? sighting.collar) !== 'YES') return false;
    return report[field] === null && sighting[field] !== null;
  });
}
