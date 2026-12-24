// What differs between the form and what is published, in the words of the API.
import type { AuthorSighting, UpdateSighting } from '@huellas/shared';
import { emailOf, phoneOf } from '../../drafts/payload';
import type { TraitValues } from '../sighting/Traits';

export interface Edit extends TraitValues {
  comment: string;
  marksNote: string;
  inCustody: boolean;
  currentLocation?: AuthorSighting['currentLocation'] & string;
  phone: string;
  email: string;
}

export const editOf = (sighting: AuthorSighting): Edit => ({
  comment: sighting.comment ?? '',
  marksNote: sighting.marksNote ?? '',
  inCustody: sighting.inCustody,
  currentLocation: sighting.currentLocation ?? undefined,
  phone: sighting.contact?.phone ?? '',
  email: sighting.contact?.email ?? '',
  colors: sighting.colors,
  size: sighting.size ?? undefined,
  sex: sighting.sex ?? undefined,
  coatLength: sighting.coatLength ?? undefined,
  collar: sighting.collar ?? undefined,
  collarColor: sighting.collarColor ?? undefined,
  marks: sighting.marks,
  noMarksSeen: sighting.noMarksSeen,
});

const TRAITS = ['size', 'sex', 'coatLength', 'collar', 'collarColor'] as const;
const same = (a: unknown[], b: unknown[]) => a.length === b.length && a.every((x) => b.includes(x));

/** Only what changed, and only what may change. */
export function changesOf(sighting: AuthorSighting, edit: Edit): UpdateSighting {
  const before = editOf(sighting);
  const changes: Record<string, unknown> = {};

  if (edit.comment.trim() !== before.comment) changes.comment = edit.comment.trim() || null;
  if (edit.marksNote.trim() !== before.marksNote) changes.marksNote = edit.marksNote.trim() || null;
  if (edit.inCustody !== before.inCustody) changes.inCustody = edit.inCustody;
  if (edit.inCustody && edit.currentLocation !== before.currentLocation) {
    changes.currentLocation = edit.currentLocation ?? null;
  }
  const phone = phoneOf(edit.phone);
  const email = emailOf(edit.email);
  const contactChanged = edit.phone.trim() !== before.phone || edit.email.trim() !== before.email;
  if (contactChanged && (phone ?? email)) {
    changes.contact = { ...(phone && { phone }), ...(email && { email }) };
  }
  if (!same(edit.colors, before.colors)) changes.colors = edit.colors;
  for (const trait of TRAITS) {
    if (edit[trait] !== before[trait]) changes[trait] = edit[trait] ?? null;
  }
  if (!same(edit.marks, before.marks)) changes.marks = edit.marks;
  if (edit.noMarksSeen !== before.noMarksSeen) changes.noMarksSeen = edit.noMarksSeen;

  return Object.fromEntries(
    Object.entries(changes).filter(([name]) => sighting.editableFields.includes(name)),
  );
}
