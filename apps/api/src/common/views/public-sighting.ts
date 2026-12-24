// A sighting as anybody sees it, the owner of a report it was matched with
// included. Every field is listed one by one: an exact point, a contact or a whole
// chip number has nowhere to travel in.
import { isShelterPublic } from '@huellas/shared';
import type { PublicSighting, ShelterVisibilityInput } from '@huellas/shared';
import type { Prisma, Sighting } from '../../generated/prisma/client.js';
import { madridDay } from '../days.js';
import type { PhotoStorage } from '../ports/photo-storage.port.js';
import { chipLast4, publicPhoto, zoneOf } from './public-fields.js';

const SHELTER = { include: { verification: { select: { status: true } } } } as const;

export const PUBLIC_SIGHTING = {
  photos: { orderBy: { position: 'asc' } },
  shelter: SHELTER,
  animal: { include: { shelter: SHELTER } },
} as const satisfies Prisma.SightingInclude;

export type SightingRow = Prisma.SightingGetPayload<{ include: typeof PUBLIC_SIGHTING }>;

export const shelterInput = (shelter: {
  status: ShelterVisibilityInput['status'];
  verification: { status: NonNullable<ShelterVisibilityInput['verification']> } | null;
}): ShelterVisibilityInput => ({
  status: shelter.status,
  verification: shelter.verification?.status ?? null,
});

/** What the row itself says, without its photo nor anything about a shelter. */
export function sightingFacts(sighting: Sighting) {
  return {
    id: sighting.id,
    status: sighting.status,
    inCustody: sighting.inCustody,
    species: sighting.species,
    colors: sighting.colors,
    breedKey: sighting.breedKey,
    size: sighting.size,
    sex: sighting.sex,
    coatLength: sighting.coatLength,
    collar: sighting.collar,
    collarColor: sighting.collarColor,
    marks: sighting.marks,
    marksNote: sighting.marksNote,
    noMarksSeen: sighting.noMarksSeen,
    comment: sighting.comment,
    chipLast4: chipLast4(sighting.chipNumber),
    occurredAt: sighting.occurredAt.toISOString(),
    publishedOn: madridDay(sighting.publishedAt),
    location: zoneOf(sighting),
    areaLabel: sighting.areaLabel,
  } satisfies Partial<PublicSighting>;
}

/**
 * Who to ask about an animal that was adopted: the shelter that held it. One that
 * is frozen or revoked gives no contact, not even for past adoptions.
 */
function adoptedVia(sighting: SightingRow): PublicSighting['adoptedVia'] {
  if (sighting.closeCause !== 'ADOPTED') return null;
  const shelter = sighting.shelter ?? sighting.animal?.shelter;
  if (!shelter || !isShelterPublic(shelterInput(shelter))) return null;
  const { name: shelterName, publicPhone, publicEmail } = shelter;
  return { shelterName, publicPhone, publicEmail };
}

/** For a sighting that `isSightingPublic` lets through. */
export function toPublicSighting(sighting: SightingRow, storage: PhotoStorage): PublicSighting {
  const [photo] = sighting.photos;
  const { shelter } = sighting;
  return {
    ...sightingFacts(sighting),
    photo: photo ? publicPhoto(photo, storage) : null,
    shelter: shelter ? { id: shelter.id, name: shelter.name } : null,
    adoptedVia: adoptedVia(sighting),
  };
}
