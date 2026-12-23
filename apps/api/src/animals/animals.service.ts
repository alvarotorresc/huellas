import { animalDescription } from '@huellas/shared';
import type { AnimalDescription, AnimalDto, CreateAnimal, UpdateAnimal } from '@huellas/shared';
import { Inject, Injectable } from '@nestjs/common';
import { AppError } from '../common/app-error.js';
import { ANIMAL_PORT } from '../common/ports/animal.port.js';
import type { AnimalPort } from '../common/ports/animal.port.js';
import { parseInput } from '../common/validation.js';
import { PrismaService } from '../database/prisma.service.js';
import type { Animal } from '../generated/prisma/client.js';
import { IdempotencyService } from '../idempotency/index.js';
import { anonymizeAnimal, anonymizeReports, removePhotos } from './animal-records.js';
import { OwnedAnimals } from './owned-animals.js';

/** What is unknown until the owner says it. */
const UNKNOWN = {
  name: null,
  breedKey: null,
  size: null,
  sex: null,
  colors: [],
  coatLength: null,
  collar: null,
  collarColor: null,
  marks: [],
  marksNote: null,
  chipNumber: null,
} satisfies Omit<AnimalDescription, 'species'>;

const descriptionOf = (animal: Animal): AnimalDescription => ({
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
});

/** The description after a partial edit, dropping what the edit leaves without sense. */
function edited(animal: Animal, changes: UpdateAnimal): AnimalDescription {
  const result = { ...descriptionOf(animal), ...changes };
  if (result.species !== animal.species && changes.breedKey === undefined) result.breedKey = null;
  if (result.collar !== 'YES' && changes.collarColor === undefined) result.collarColor = null;
  return parseInput(animalDescription, result);
}

@Injectable()
export class AnimalsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly idempotency: IdempotencyService,
    private readonly owned: OwnedAnimals,
    @Inject(ANIMAL_PORT) private readonly records: AnimalPort,
  ) {}

  async create(userId: string, key: string, input: CreateAnimal): Promise<AnimalDto> {
    const description = parseInput(animalDescription, { ...UNKNOWN, ...input });
    const { resourceId } = await this.idempotency.once(
      { scope: `POST /animals:${userId}`, key, body: input },
      (tx) => this.records.createFromFields(tx, description, userId),
    );
    return this.owned.get(userId, resourceId);
  }

  /** The reports already made keep their own copy, so they do not change. */
  async update(userId: string, animalId: string, changes: UpdateAnimal): Promise<AnimalDto> {
    await this.prisma.$transaction(async (tx) => {
      const animal = await this.owned.lock(tx, userId, animalId);
      await tx.animal.update({ where: { id: animalId }, data: edited(animal, changes) });
    });
    return this.owned.get(userId, animalId);
  }

  /**
   * Deletes the profile. One with reports behind it cannot go, so it and they are
   * emptied of personal data instead.
   */
  async delete(userId: string, animalId: string): Promise<void> {
    const storageKeys = await this.prisma.$transaction(async (tx) => {
      await this.owned.lock(tx, userId, animalId);
      const open = await tx.lostReport.findFirst({
        where: { animalId, status: 'OPEN' },
        select: { id: true },
      });
      if (open) throw new AppError('ANIMAL_HAS_OPEN_REPORT', 409, { reportId: open.id });

      // A draft was never published: it goes with the profile.
      const draft = { animalId, status: 'DRAFT' } as const;
      const removed = await removePhotos(tx, { lostReport: draft });
      await tx.lostReport.deleteMany({ where: draft });

      if ((await tx.lostReport.count({ where: { animalId } })) === 0) {
        removed.push(...(await removePhotos(tx, { animalId })));
        await tx.animal.delete({ where: { id: animalId } });
      } else {
        removed.push(...(await anonymizeReports(tx, animalId)));
        removed.push(...(await anonymizeAnimal(tx, animalId)));
      }
      return removed;
    });
    await this.owned.deleteUnusedFiles(storageKeys);
  }
}
