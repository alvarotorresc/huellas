import type { PhotoDto } from '@huellas/shared';
import { mediaUrl } from '../../api/config';
import type { PhotoSource } from '../../ui/Photo';

export function photoSource(photo: PhotoDto, size: keyof PhotoDto['urls'] = 'medium'): PhotoSource {
  return { src: mediaUrl(photo.urls[size]), focal: photo.focal, sensitive: photo.sensitive };
}

/**
 * For the photos of a shelter, taken in a hurry: where nobody pointed at the face,
 * the frame leans to the top, which is where a head usually is.
 */
export function headFirst(photo: PhotoDto, size: keyof PhotoDto['urls'] = 'medium'): PhotoSource {
  const source = photoSource(photo, size);
  const untouched = photo.focal.x === 0.5 && photo.focal.y === 0.5;
  return untouched ? { ...source, focal: { x: 0.5, y: 0.15 } } : source;
}
