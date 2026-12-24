// What somebody has answered so far, kept on their device, so that closing the
// page, a dead battery or a lost signal cost nothing.
import {
  COAT_LENGTHS,
  COLLAR_COLORS,
  COLLAR_STATUSES,
  COLORS,
  CURRENT_LOCATIONS,
  LOCATION_SOURCES,
  MARKS,
  SEXES,
  SIZES,
  SPECIES,
} from '@levy/shared';
import { z } from 'zod';
import { readStored, removeStored, writeStored } from '../api/storage';

/** After a day "a while ago" no longer means what it meant. */
export const DRAFT_HOURS = 24;

const NAME = 'sighting-draft';

export const TIME_CHOICES = ['now', 'tenMinutes', 'hour', 'other'] as const;
export type TimeChoice = (typeof TIME_CHOICES)[number];

const fraction = z.number().min(0).max(1);

const draftSchema = z.object({
  savedAt: z.number(),
  step: z.number().int().min(1).max(4),
  /** The report whose page it was started from. */
  fromReportCode: z.string().optional(),
  species: z.enum(SPECIES).optional(),
  inCustody: z.boolean().optional(),
  location: z
    .object({
      lat: z.number(),
      lng: z.number(),
      source: z.enum(LOCATION_SOURCES),
      /** What the person reads: the address they chose. */
      label: z.string().optional(),
      /** Neighbourhood or town, safe to publish. */
      areaLabel: z.string().nullish(),
    })
    .optional(),
  timeChoice: z.enum(TIME_CHOICES),
  occurredAt: z.string().optional(),
  photo: z
    .object({
      dataUrl: z.string(),
      focal: z.object({ x: fraction, y: fraction }),
      sensitive: z.boolean(),
    })
    .optional(),
  comment: z.string(),
  phone: z.string(),
  email: z.string(),
  currentLocation: z.enum(CURRENT_LOCATIONS).optional(),
  colors: z.array(z.enum(COLORS)),
  size: z.enum(SIZES).optional(),
  sex: z.enum(SEXES).optional(),
  coatLength: z.enum(COAT_LENGTHS).optional(),
  collar: z.enum(COLLAR_STATUSES).optional(),
  collarColor: z.enum(COLLAR_COLORS).optional(),
  marks: z.array(z.enum(MARKS)),
  noMarksSeen: z.boolean(),
  chipNumber: z.string(),
  /** Set when it is first sent: the same key never publishes twice. */
  key: z.string().optional(),
});

export type SightingDraft = z.infer<typeof draftSchema>;

export const emptyDraft = (fromReportCode?: string): SightingDraft => ({
  savedAt: Date.now(),
  step: 1,
  fromReportCode,
  timeChoice: 'now',
  comment: '',
  phone: '',
  email: '',
  colors: [],
  marks: [],
  noMarksSeen: false,
  chipNumber: '',
});

/**
 * Whether there is anything in it that would be a pity to lose. A page brings the kind
 * of animal with it: having opened it is no answer.
 */
export const isStarted = (draft: SightingDraft): boolean =>
  draft.fromReportCode
    ? draft.step > 1 || draft.location !== undefined
    : draft.species !== undefined || draft.inCustody !== undefined;

export function loadDraft(now = Date.now()): SightingDraft | null {
  const stored = readStored(NAME);
  if (!stored) return null;
  try {
    const draft = draftSchema.parse(JSON.parse(stored));
    if (now - draft.savedAt <= DRAFT_HOURS * 3_600_000) return draft;
  } catch {
    // Written by another version, or half written: not worth keeping.
  }
  removeStored(NAME);
  return null;
}

/** Without room for the photo, the rest is still kept. Answers what was kept. */
export function saveDraft(draft: SightingDraft): 'all' | 'without-photo' | 'nothing' {
  const stamped = { ...draft, savedAt: Date.now() };
  if (writeStored(NAME, JSON.stringify(stamped))) return 'all';
  return writeStored(NAME, JSON.stringify({ ...stamped, photo: undefined }))
    ? 'without-photo'
    : 'nothing';
}

export const clearDraft = (): void => removeStored(NAME);
