// The few things every view of a report or a sighting says the same way.
import { appConfig, formatCode, PUBLIC_RADIUS_METERS } from '@huellas/shared';
import type { PublicZone } from '@huellas/shared';
import { toPhotoDto } from '../photos/photo-dto.js';
import type { PhotoStorage } from '../ports/photo-storage.port.js';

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

/** Public photos need no signature: the photo route checks who they belong to. */
export const publicPhoto = (photo: Parameters<typeof toPhotoDto>[0], storage: PhotoStorage) =>
  toPhotoDto(photo, storage, { signed: false });
