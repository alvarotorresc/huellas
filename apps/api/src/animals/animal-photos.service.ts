import { limits } from '@huellas/shared';
import type { PhotoDto, PhotoUpdate } from '@huellas/shared';
import { Injectable } from '@nestjs/common';
import { PhotoAlbum } from '../common/photos/photo-album.js';
import type { Album, PhotoUpload } from '../common/photos/photo-album.js';
import { OwnedAnimals } from './owned-animals.js';

@Injectable()
export class AnimalPhotosService {
  constructor(
    private readonly album: PhotoAlbum,
    private readonly owned: OwnedAnimals,
  ) {}

  add(userId: string, animalId: string, key: string, upload: PhotoUpload): Promise<PhotoDto> {
    return this.album.add(this.albumOf(userId, animalId), key, upload);
  }

  update(
    userId: string,
    animalId: string,
    photoId: string,
    changes: PhotoUpdate,
  ): Promise<PhotoDto> {
    return this.album.update(this.albumOf(userId, animalId), photoId, changes);
  }

  delete(userId: string, animalId: string, photoId: string): Promise<void> {
    return this.album.delete(this.albumOf(userId, animalId), photoId);
  }

  private albumOf(userId: string, animalId: string): Album {
    return {
      owner: { animalId },
      lock: (tx) => this.owned.lock(tx, userId, animalId),
      scope: `POST /animals/${animalId}/photos:${userId}`,
      max: limits.photosPerAnimal,
      holder: { userId },
    };
  }
}
