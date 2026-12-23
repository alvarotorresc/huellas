// From what was answered to what the API takes.
import { containsContact } from '@huellas/shared';
import type { SightingInput } from '../api/sightings';
import type { SightingDraft, TimeChoice } from './sighting-draft';

const MINUTE = 60_000;

/** The moment a choice stood for when it was made. `other` is typed by hand. */
export function momentOf(choice: Exclude<TimeChoice, 'other'>, now = Date.now()): string {
  const ago = { now: 0, tenMinutes: 10, hour: 60 }[choice];
  return new Date(now - ago * MINUTE).toISOString();
}

/** A Spanish number typed without its prefix gets it. */
export function phoneOf(input: string): string | undefined {
  const compact = input.replace(/[\s().-]/g, '').replace(/^00/, '+');
  const full = /^[6-9]\d{8}$/.test(compact) ? `+34${compact}` : compact;
  return /^\+[1-9]\d{7,14}$/.test(full) ? full : undefined;
}

export const emailOf = (input: string): string | undefined => {
  const value = input.trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value) ? value : undefined;
};

export const chipOf = (input: string): string | undefined => {
  const value = input.replace(/[\s.-]/g, '').toUpperCase();
  return /^[0-9A-Z]{9,15}$/.test(value) ? value : undefined;
};

export type ContactProblem = 'phone' | 'email' | 'required' | null;

export function contactProblem(draft: SightingDraft): ContactProblem {
  if (draft.phone.trim() && !phoneOf(draft.phone)) return 'phone';
  if (draft.email.trim() && !emailOf(draft.email)) return 'email';
  return draft.inCustody && !phoneOf(draft.phone) && !emailOf(draft.email) ? 'required' : null;
}

export const commentProblem = (comment: string): boolean => containsContact(comment);

/** `null` while something required is missing. */
export function payloadOf(draft: SightingDraft): SightingInput | null {
  const { species, inCustody, location, occurredAt } = draft;
  if (!species || inCustody === undefined || !location || !occurredAt) return null;
  if (inCustody && !draft.currentLocation) return null;
  if (contactProblem(draft) || commentProblem(draft.comment)) return null;

  const phone = phoneOf(draft.phone);
  const email = emailOf(draft.email);
  const collar = draft.collar ?? null;

  return {
    species,
    inCustody,
    location: { lat: location.lat, lng: location.lng, source: location.source },
    areaLabel: location.areaLabel ?? null,
    occurredAt,
    ...(inCustody && { currentLocation: draft.currentLocation }),
    ...((phone ?? email) && { contact: { ...(phone && { phone }), ...(email && { email }) } }),
    comment: draft.comment.trim() || null,
    colors: draft.colors,
    size: draft.size ?? null,
    sex: draft.sex ?? null,
    coatLength: draft.coatLength ?? null,
    collar,
    collarColor: collar === 'YES' ? (draft.collarColor ?? null) : null,
    marks: draft.marks,
    noMarksSeen: draft.noMarksSeen,
    ...(chipOf(draft.chipNumber) && { chipNumber: chipOf(draft.chipNumber) }),
    ...(draft.photo && { sensitive: draft.photo.sensitive, focal: draft.photo.focal }),
    ...(draft.fromReportCode && { fromReportCode: draft.fromReportCode }),
  };
}
