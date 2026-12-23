// What people without an account see of reports, sightings and adoptions. Every
// field is listed one by one: nothing stored reaches a response by being added to
// a table. Exact points, contacts, whole chip numbers and owners are not even read
// into these shapes.
import { appConfig, formatCode, isShelterPublic, PUBLIC_RADIUS_METERS } from '@huellas/shared';
import type {
  OpenPublicLostReport,
  PublicLostReport,
  PublicShelterAnimal,
  PublicSighting,
  PublicZone,
  ShelterVisibilityInput,
} from '@huellas/shared';
import { madridDay } from '../common/days.js';
import { toPhotoDto } from '../common/photos/photo-dto.js';
import type { PhotoStorage } from '../common/ports/photo-storage.port.js';
import type { Prisma } from '../generated/prisma/client.js';

const PHOTOS = { orderBy: { position: 'asc' } } as const;
const SHELTER = { include: { verification: { select: { status: true } } } } as const;

export const PUBLIC_REPORT = {
  shortCode: { select: { code: true } },
  photos: PHOTOS,
} as const satisfies Prisma.LostReportInclude;
export type ReportRow = Prisma.LostReportGetPayload<{ include: typeof PUBLIC_REPORT }>;

export const PUBLIC_SIGHTING = {
  photos: PHOTOS,
  shelter: SHELTER,
  animal: { include: { shelter: SHELTER } },
} as const satisfies Prisma.SightingInclude;
export type SightingRow = Prisma.SightingGetPayload<{ include: typeof PUBLIC_SIGHTING }>;

export const ADOPTABLE_ANIMAL = {
  shortCode: { select: { code: true } },
  photos: PHOTOS,
  shelter: SHELTER,
} as const satisfies Prisma.AnimalInclude;
export type AnimalRow = Prisma.AnimalGetPayload<{ include: typeof ADOPTABLE_ANIMAL }>;

export const codeOf = (shortCode: { code: string } | null): string =>
  formatCode(shortCode!.code, appConfig.codePrefix);

export const chipLast4 = (chip: string | null): string | null => chip?.slice(-4) ?? null;

export function zoneOf(row: {
  publicLat: number | null;
  publicLng: number | null;
}): PublicZone | null {
  const { publicLat: lat, publicLng: lng } = row;
  return lat === null || lng === null ? null : { lat, lng, radiusMeters: PUBLIC_RADIUS_METERS };
}

export const shelterInput = (shelter: {
  status: ShelterVisibilityInput['status'];
  verification: { status: NonNullable<ShelterVisibilityInput['verification']> } | null;
}): ShelterVisibilityInput => ({
  status: shelter.status,
  verification: shelter.verification?.status ?? null,
});

/** Public photos need no signature: the photo route checks who they belong to. */
export const publicPhoto = (photo: Parameters<typeof toPhotoDto>[0], storage: PhotoStorage) =>
  toPhotoDto(photo, storage, { signed: false });

function openReport(report: ReportRow, storage: PhotoStorage): OpenPublicLostReport {
  return {
    code: codeOf(report.shortCode),
    state: 'OPEN',
    name: report.name,
    species: report.species,
    colors: report.colors,
    breedKey: report.breedKey,
    size: report.size,
    sex: report.sex,
    coatLength: report.coatLength,
    collar: report.collar,
    collarColor: report.collarColor,
    marks: report.marks,
    marksNote: report.marksNote,
    chipLast4: chipLast4(report.chipNumber),
    photos: report.photos.map((photo) => publicPhoto(photo, storage)),
    location: zoneOf(report)!,
    areaLabel: report.areaLabel,
    lostAt: report.lostAt!.toISOString(),
    publishedOn: madridDay(report.publishedAt!),
    hasPhone: report.ownerPhoneCiphertext !== null,
  };
}

/** `visibility` is what `isReportPublic` says about the report. */
export function toPublicLostReport(
  report: ReportRow,
  visibility: 'FULL' | 'CLOSED_NOTICE',
  storage: PhotoStorage,
): PublicLostReport {
  if (visibility === 'FULL') return openReport(report, storage);
  return {
    code: codeOf(report.shortCode),
    state: report.closeReason === 'FOUND' ? 'CLOSED_FOUND' : 'CLOSED_OTHER',
    name: report.name,
  };
}

/** For a sighting that `isSightingPublic` lets through. */
export function toPublicSighting(sighting: SightingRow, storage: PhotoStorage): PublicSighting {
  const [photo] = sighting.photos;
  // A shelter that is frozen or revoked gives no contact, not even for past adoptions.
  const shelter = sighting.closeCause === 'ADOPTED' ? sighting.animal?.shelter : null;
  const adopter = shelter && isShelterPublic(shelterInput(shelter)) ? shelter : null;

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
    photo: photo ? publicPhoto(photo, storage) : null,
    location: zoneOf(sighting),
    areaLabel: sighting.areaLabel,
    shelter: sighting.shelter ? { id: sighting.shelter.id, name: sighting.shelter.name } : null,
    adoptedVia: adopter
      ? {
          shelterName: adopter.name,
          publicPhone: adopter.publicPhone,
          publicEmail: adopter.publicEmail,
        }
      : null,
  };
}

export function toAdoptableAnimal(
  animal: AnimalRow,
  status: PublicShelterAnimal['status'],
  storage: PhotoStorage,
): PublicShelterAnimal {
  return {
    code: codeOf(animal.shortCode),
    status,
    name: animal.name,
    species: animal.species,
    colors: animal.colors,
    breedKey: animal.breedKey,
    size: animal.size,
    sex: animal.sex,
    coatLength: animal.coatLength,
    collar: animal.collar,
    collarColor: animal.collarColor,
    marks: animal.marks,
    marksNote: animal.marksNote,
    approxAgeMonths: animal.approxAgeMonths,
    neutered: animal.neutered,
    temperament: animal.temperament,
    adoptionRequirements: animal.adoptionRequirements,
    chipLast4: chipLast4(animal.chipNumber),
    photos: animal.photos.map((photo) => publicPhoto(photo, storage)),
  };
}
