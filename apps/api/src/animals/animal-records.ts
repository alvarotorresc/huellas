// What happens to the row of an animal: it is born with a code, changes state and,
// when it goes, leaves no personal data behind.
import { canTransition, machines } from '@huellas/shared';
import type { Actor } from '@huellas/shared';
import { Inject, Injectable } from '@nestjs/common';
import { AppError } from '../common/app-error.js';
import type { AnimalFields, AnimalPort } from '../common/ports/animal.port.js';
import { SHORT_CODE_PORT } from '../common/ports/short-code.port.js';
import type { ShortCodePort } from '../common/ports/short-code.port.js';
import type { Tx } from '../common/ports/tx.js';
import type { AnimalStatus, Prisma } from '../generated/prisma/client.js';

/** Holds the row until the transaction ends, so that two changes cannot cross. */
export async function lockAnimal(tx: Tx, animalId: string): Promise<void> {
  await tx.$queryRaw`SELECT 1 FROM animals WHERE id = ${animalId}::uuid FOR UPDATE`;
}

/** Deletes photo rows and returns their storage keys, whose files may now be unused. */
export async function removePhotos(tx: Tx, where: Prisma.PhotoWhereInput): Promise<string[]> {
  const photos = await tx.photo.findMany({ where, select: { storageKey: true } });
  await tx.photo.deleteMany({ where });
  return photos.map((photo) => photo.storageKey);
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

/**
 * The reports of an animal carry their own copy of it, so they lose the same: what
 * stays is the species, the description in closed fields, the published zone and
 * the dates. The area label goes too, because it may spell out an address.
 */
export async function anonymizeReports(tx: Tx, animalId: string): Promise<string[]> {
  const storageKeys = await removePhotos(tx, { lostReport: { animalId } });
  await tx.lostReport.updateMany({
    where: { animalId, anonymizedAt: null },
    data: {
      ownerUserId: null,
      name: null,
      chipNumber: null,
      marksNote: null,
      ownerPhoneCiphertext: null,
      ownerPhoneKeyVersion: null,
      exactLat: null,
      exactLng: null,
      locationSource: null,
      areaLabel: null,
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
        photos: {
          create: seen.photos.map(
            ({ position, storageKey, width, height, byteSize, focalX, focalY }) => ({
              position,
              storageKey,
              width,
              height,
              byteSize,
              focalX,
              focalY,
            }),
          ),
        },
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
