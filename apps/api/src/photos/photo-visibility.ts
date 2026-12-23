import { isReportPublic, isShelterPublic, isSightingPublic } from '@huellas/shared';
import type { ShelterVisibilityInput } from '@huellas/shared';
import type { Prisma } from '../generated/prisma/client.js';

const shelter = {
  select: { status: true, verification: { select: { status: true } } },
} as const;

/** What has to be read of a photo to know who may see it. */
export const PHOTO_WITH_OWNER = {
  storageKey: true,
  lostReport: { select: { status: true, closedAt: true, anonymizedAt: true } },
  sighting: { select: { status: true, shelter } },
  animal: { select: { status: true, anonymizedAt: true, shelter } },
} as const satisfies Prisma.PhotoSelect;

export type PhotoWithOwner = Prisma.PhotoGetPayload<{ select: typeof PHOTO_WITH_OWNER }>;

const shelterInput = (row: {
  status: ShelterVisibilityInput['status'];
  verification: { status: NonNullable<ShelterVisibilityInput['verification']> } | null;
}): ShelterVisibilityInput => ({
  status: row.status,
  verification: row.verification?.status ?? null,
});

/** Whether anybody may see the photo. Everything else needs a signed address. */
export function isPhotoPublic(
  { lostReport, sighting, animal }: PhotoWithOwner,
  now: Date,
): boolean {
  // Only an open report shows its photos; a closed one just says that it closed.
  if (lostReport) return isReportPublic(lostReport, now) === 'FULL';
  if (sighting) {
    const holder = sighting.shelter ? shelterInput(sighting.shelter) : undefined;
    return isSightingPublic(sighting, holder) !== false;
  }
  // An animal profile is private, except while a public shelter offers it for adoption.
  if (!animal?.shelter || animal.anonymizedAt) return false;
  const offered = animal.status === 'ADOPTION_AVAILABLE' || animal.status === 'ADOPTION_RESERVED';
  return offered && isShelterPublic(shelterInput(animal.shelter));
}
