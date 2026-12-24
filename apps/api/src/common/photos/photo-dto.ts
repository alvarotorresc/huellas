import type { PhotoDto } from '@huellas/shared';
import type { Photo } from '../../generated/prisma/client.js';
import type { PhotoStorage, PhotoVariant } from '../ports/photo-storage.port.js';

/** A private photo gets signed addresses, which open it for an hour. */
export function toPhotoDto(
  photo: Pick<Photo, 'id' | 'width' | 'height' | 'focalX' | 'focalY' | 'sensitive'>,
  storage: PhotoStorage,
  { signed }: { signed: boolean },
): PhotoDto {
  const url = (variant: PhotoVariant) => storage.urlFor(photo.id, variant, { signed });

  return {
    id: photo.id,
    urls: { thumb: url('thumb'), medium: url('medium'), full: url('original') },
    width: photo.width,
    height: photo.height,
    focal: { x: photo.focalX, y: photo.focalY },
    sensitive: photo.sensitive,
  };
}
