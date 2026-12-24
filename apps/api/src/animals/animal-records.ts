// What happens to the row of an animal: it is born with a code, changes state and,
// when it goes, leaves no personal data behind.
import { canTransition, machines } from '@huellas/shared';
import type { Actor } from '@huellas/shared';
import { Inject, Injectable } from '@nestjs/common';
import { AppError } from '../common/app-error.js';
import type { AnimalFields, AnimalPort } from '../common/ports/animal.port.js';
import { copyPhotos, removePhotos } from '../common/photos/photo-rows.js';
import { SHORT_CODE_PORT } from '../common/ports/short-code.port.js';
import type { ShortCodePort } from '../common/ports/short-code.port.js';
import type { Tx } from '../common/ports/tx.js';
import type { AnimalStatus } from '../generated/prisma/client.js';

/** Holds the row until the transaction ends, so that two changes cannot cross. */
export async function lockAnimal(tx: Tx, animalId: string): Promise<void> {
  await tx.$queryRaw`SELECT 1 FROM animals WHERE id = ${animalId}::uuid FOR UPDATE`;
}

/**
 * Keeps the animal for the reports that point to it, without its owner, name,
 * chip, free text or photos. Returns the storage keys of the removed photos.
 */
export async function anonymizeAnimal(tx: Tx, animalId: string): Promise<string[]> {
  const storageKeys = await removePhotos(tx, { animalId });
  await tx.animalOwner.deleteMany({ where: { animalId } });
  await tx.animal.update({
    where: { id: animalId },
    data: {
      name: null,
      chipNumber: null,
      marksNote: null,
      temperament: null,
      adoptionRequirements: null,
      shelterId: null,
      anonymizedAt: new Date(),
    },
  });
  return storageKeys;
}

@Injectable()
export class AnimalRecords implements AnimalPort {
  constructor(@Inject(SHORT_CODE_PORT) private readonly codes: ShortCodePort) {}

  async createFromFields(tx: Tx, fields: AnimalFields, ownerUserId?: string): Promise<string> {
    const { id } = await tx.animal.create({
      data: {
        ...fields,
        owners: ownerUserId ? { create: { userId: ownerUserId } } : undefined,
      },
      select: { id: true },
    });
    await this.codes.assign(tx, { animalId: id });
    return id;
  }

  /** The animal nobody claimed, as the sighting described it, now held by a shelter. */
  async createFromSighting(tx: Tx, sightingId: string, shelterId: string): Promise<string> {
    const seen = await tx.sighting.findUnique({
      where: { id: sightingId },
      include: { photos: true },
    });
    if (!seen) throw new AppError('NOT_FOUND', 404);

    const { id } = await tx.animal.create({
      data: {
        status: 'AT_SHELTER',
        shelterId,
        species: seen.species,
        breedKey: seen.breedKey,
        size: seen.size,
        sex: seen.sex,
        colors: seen.colors,
        coatLength: seen.coatLength,
        collar: seen.collar,
        collarColor: seen.collarColor,
        marks: seen.marks,
        marksNote: seen.marksNote,
        chipNumber: seen.chipNumber,
        // New rows over the same files.
        photos: { create: copyPhotos(seen.photos) },
      },
      select: { id: true },
    });
    await this.codes.assign(tx, { animalId: id });
    return id;
  }

  async setStatus(tx: Tx, animalId: string, to: AnimalStatus, actor: Actor): Promise<void> {
    await lockAnimal(tx, animalId);
    const animal = await tx.animal.findUnique({
      where: { id: animalId },
      select: { status: true, anonymizedAt: true },
    });
    if (!animal) throw new AppError('NOT_FOUND', 404);
    if (animal.anonymizedAt) throw new AppError('ANIMAL_ANONYMIZED', 409);
    if (!canTransition(machines.animal, animal.status, to, actor)) {
      throw new AppError('INVALID_TRANSITION', 409);
    }
    await tx.animal.update({ where: { id: animalId }, data: { status: to } });
  }
}
