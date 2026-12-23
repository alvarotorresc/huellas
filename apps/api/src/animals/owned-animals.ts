// What the two services of the owner share: whose animal it is, how it is shown
// and what to do with the files of the photos it loses.
import type { AnimalDto } from '@huellas/shared';
import { Inject, Injectable } from '@nestjs/common';
import { AppError } from '../common/app-error.js';
import { holdActiveAccount } from '../common/held-account.js';
import { PHOTO_STORAGE } from '../common/ports/photo-storage.port.js';
import type { PhotoStorage } from '../common/ports/photo-storage.port.js';
import type { Tx } from '../common/ports/tx.js';
import { PrismaService } from '../database/prisma.service.js';
import type { Photo } from '../generated/prisma/client.js';
import { lockAnimal } from './animal-records.js';
import { ANIMAL_WITH_HISTORY, toAnimalDto } from '../common/animal-dto.js';
import type { AnimalWithHistory } from '../common/animal-dto.js';
import { toPhotoDto } from '../common/photos/photo-dto.js';
import { deleteUnusedFiles } from '../common/photos/photo-rows.js';

@Injectable()
export class OwnedAnimals {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(PHOTO_STORAGE) private readonly storage: PhotoStorage,
  ) {}

  /**
   * Locks the account and the animal for the rest of the transaction. Somebody
   * else's animal answers the same as one that does not exist.
   */
  async lock(tx: Tx, userId: string, animalId: string) {
    await holdActiveAccount(tx, userId);
    await lockAnimal(tx, animalId);
    const animal = await tx.animal.findFirst({
      where: { id: animalId, owners: { some: { userId } } },
    });
    if (!animal) throw new AppError('NOT_FOUND', 404);
    return animal;
  }

  async list(userId: string): Promise<AnimalDto[]> {
    const animals = await this.prisma.animal.findMany({
      where: { owners: { some: { userId } }, anonymizedAt: null },
      include: ANIMAL_WITH_HISTORY,
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    return animals.map((animal) => this.view(animal));
  }

  async get(userId: string, animalId: string): Promise<AnimalDto> {
    const animal = await this.prisma.animal.findFirst({
      where: { id: animalId, owners: { some: { userId } } },
      include: ANIMAL_WITH_HISTORY,
    });
    if (!animal) throw new AppError('NOT_FOUND', 404);
    return this.view(animal);
  }

  photo(photo: Photo) {
    return toPhotoDto(photo, this.storage, { signed: true });
  }

  /** Removes the files that no row uses any more. Call it after the commit. */
  deleteUnusedFiles(storageKeys: string[]): Promise<void> {
    return deleteUnusedFiles(this.prisma, this.storage, storageKeys);
  }

  private view(animal: AnimalWithHistory): AnimalDto {
    return toAnimalDto(
      animal,
      animal.photos.map((photo) => this.photo(photo)),
    );
  }
}
