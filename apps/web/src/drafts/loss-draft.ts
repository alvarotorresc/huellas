// A loss half told, kept on the device: a dead battery, a lost signal or the trip
// to the mail application cost nothing.
import {
  COAT_LENGTHS,
  COLLAR_COLORS,
  COLLAR_STATUSES,
  COLORS,
  LOCATION_SOURCES,
  MARKS,
  SEXES,
  SIZES,
  SPECIES,
} from '@huellas/shared';
import { z } from 'zod';
import { readStored, removeStored, writeStored } from '../api/storage';
import { EMPTY_ANIMAL } from '../features/animals/fields';
import { TIME_CHOICES } from './sighting-draft';

export const LOSS_DRAFT = 'loss-draft';
/** After two days the time and the place have to be told again. */
export const LOSS_DRAFT_HOURS = 48;

export const LOSS_STEPS = ['who', 'species', 'photo', 'traits', 'place', 'account'] as const;
export type LossStep = (typeof LOSS_STEPS)[number];

const fraction = z.number().min(0).max(1);
const focal = z.object({ x: fraction, y: fraction });

const draftSchema = z.object({
  savedAt: z.number(),
  step: z.enum(LOSS_STEPS),
  /** Set when it starts from a profile. */
  animalId: z.string().optional(),
  /** The profile already has one: none is asked. */
  profilePhoto: z.boolean(),
  values: z.object({
    species: z.enum(SPECIES).optional(),
    name: z.string(),
    breedKey: z.string().optional(),
    colors: z.array(z.enum(COLORS)),
    size: z.enum(SIZES).optional(),
    sex: z.enum(SEXES).optional(),
    coatLength: z.enum(COAT_LENGTHS).optional(),
    collar: z.enum(COLLAR_STATUSES).optional(),
    collarColor: z.enum(COLLAR_COLORS).optional(),
    marks: z.array(z.enum(MARKS)),
    noMarksSeen: z.boolean(),
    marksNote: z.string(),
    chipNumber: z.string(),
  }),
  photo: z.object({ dataUrl: z.string(), focal }).optional(),
  location: z
    .object({
      lat: z.number(),
      lng: z.number(),
      source: z.enum(LOCATION_SOURCES),
      label: z.string().optional(),
      areaLabel: z.string().nullish(),
    })
    .optional(),
  timeChoice: z.enum(TIME_CHOICES).optional(),
  occurredAt: z.string().optional(),
  showPhone: z.boolean(),
  phone: z.string(),
  /** The draft the API has, once made. */
  reportId: z.string().optional(),
  photoSent: z.boolean(),
  /** "Publish" has been pressed: signing in is followed by publishing. */
  wanted: z.boolean(),
  /** Sent with each request, so that trying again never makes two of anything. */
  keys: z.object({ report: z.string(), photo: z.string(), publish: z.string() }),
});

export type LossDraft = z.infer<typeof draftSchema>;

export const newKeys = (): LossDraft['keys'] => ({
  report: window.crypto.randomUUID(),
  photo: window.crypto.randomUUID(),
  publish: window.crypto.randomUUID(),
});

export const emptyLoss = (): LossDraft => ({
  savedAt: Date.now(),
  step: 'species',
  profilePhoto: false,
  values: EMPTY_ANIMAL,
  showPhone: false,
  phone: '',
  photoSent: false,
  wanted: false,
  keys: newKeys(),
});

/** Whether there is anything in it that would be a pity to lose. */
export const isStarted = (draft: LossDraft): boolean =>
  draft.values.species !== undefined || draft.animalId !== undefined;

export function parseLoss(stored: string | null, now = Date.now()): LossDraft | null {
  if (!stored) return null;
  try {
    const draft = draftSchema.parse(JSON.parse(stored));
    return now - draft.savedAt <= LOSS_DRAFT_HOURS * 3_600_000 ? draft : null;
  } catch {
    return null;
  }
}

export const loadLoss = (): LossDraft | null => parseLoss(readStored(LOSS_DRAFT));

/** Without room for the photo, the rest is still kept. */
export function saveLoss(draft: LossDraft): 'all' | 'without-photo' | 'nothing' {
  const stamped = { ...draft, savedAt: Date.now() };
  if (writeStored(LOSS_DRAFT, JSON.stringify(stamped))) return 'all';
  return writeStored(LOSS_DRAFT, JSON.stringify({ ...stamped, photo: undefined }))
    ? 'without-photo'
    : 'nothing';
}

export const clearLoss = (): void => removeStored(LOSS_DRAFT);

/** The first thing still missing for a loss to be publishable. */
export function missingStep({ animalId, values, photo, profilePhoto }: LossDraft): LossStep {
  if (!animalId && !values.species) return 'species';
  if (!photo && !profilePhoto) return 'photo';
  if (values.colors.length === 0 || !values.size) return 'traits';
  return 'place';
}
