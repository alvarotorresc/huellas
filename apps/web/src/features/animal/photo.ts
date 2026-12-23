import type { PhotoDto } from '@huellas/shared';
import { mediaUrl } from '../../api/config';
import type { PhotoSource } from '../../ui/Photo';

export function photoSource(photo: PhotoDto, size: keyof PhotoDto['urls'] = 'medium'): PhotoSource {
  return { src: mediaUrl(photo.urls[size]), focal: photo.focal, sensitive: photo.sensitive };
}
