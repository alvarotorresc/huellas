import { appConfig, formatCode } from '@huellas/shared';
import type { AnimalDto, PhotoDto } from '@huellas/shared';
import type { PhotoStorage } from '../common/ports/photo-storage.port.js';
import type { Photo, Prisma } from '../generated/prisma/client.js';

export const ANIMAL_WITH_HISTORY = {
  shortCode: { select: { code: true } },
  photos: { orderBy: { position: 'asc' } },
  reports: {
    select: { id: true, status: true, lostAt: true, shortCode: { select: { code: true } } },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  },
} as const satisfies Prisma.AnimalInclude;

export type AnimalWithHistory = Prisma.AnimalGetPayload<{ include: typeof ANIMAL_WITH_HISTORY }>;

const withPrefix = (code: string) => formatCode(code, appConfig.codePrefix);

/** The photo of a profile is private, so its addresses are signed. */
export function toPhotoDto(photo: Photo, storage: PhotoStorage): PhotoDto {
  const url = (variant: 'original' | 'medium' | 'thumb') =>
    storage.urlFor(photo.id, variant, { signed: true });

  return {
    id: photo.id,
    urls: { thumb: url('thumb'), medium: url('medium'), full: url('original') },
    width: photo.width,
    height: photo.height,
    focal: { x: photo.focalX, y: photo.focalY },
    sensitive: photo.sensitive,
  };
}

export function toAnimalDto(animal: AnimalWithHistory, photos: PhotoDto[]): AnimalDto {
  return {
    id: animal.id,
    // Every profile gets its code in the transaction that creates it.
    code: withPrefix(animal.shortCode!.code),
    status: animal.status,
    species: animal.species,
    name: animal.name,
    breedKey: animal.breedKey,
    size: animal.size,
    sex: animal.sex,
    colors: animal.colors,
    coatLength: animal.coatLength,
    collar: animal.collar,
    collarColor: animal.collarColor,
    marks: animal.marks,
    marksNote: animal.marksNote,
    chipNumber: animal.chipNumber,
    photos,
    reports: animal.reports.map((report) => ({
      id: report.id,
      code: report.shortCode ? withPrefix(report.shortCode.code) : null,
      status: report.status,
      lostAt: report.lostAt?.toISOString() ?? null,
    })),
  };
}
