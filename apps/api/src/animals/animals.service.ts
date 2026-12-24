import { animalDescription, UNKNOWN_ANIMAL } from '@huellas/shared';
import type { AnimalDto, CreateAnimal, UpdateAnimal } from '@huellas/shared';
import { Inject, Injectable } from '@nestjs/common';
import { AppError } from '../common/app-error.js';
import { holdActiveAccount } from '../common/held-account.js';
import { ANIMAL_PORT } from '../common/ports/animal.port.js';
import type { AnimalPort } from '../common/ports/animal.port.js';
import { removePhotos } from '../common/photos/photo-rows.js';
import { anonymizeReports } from '../common/report-anonymization.js';
import { StorageAllowance } from '../common/storage-allowance.js';
import { parseInput } from '../common/validation.js';
import { descriptionOf, editDescription } from '../common/description.js';
import { PrismaService } from '../database/prisma.service.js';
import { IdempotencyService } from '../idempotency/index.js';
import { anonymizeAnimal } from './animal-records.js';
import { OwnedAnimals } from './owned-animals.js';

@Injectable()
export class AnimalsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly idempotency: IdempotencyService,
    private readonly owned: OwnedAnimals,
    private readonly allowance: StorageAllowance,
    @Inject(ANIMAL_PORT) private readonly records: AnimalPort,
  ) {}

  async create(userId: string, key: string, input: CreateAnimal): Promise<AnimalDto> {
    const description = parseInput(animalDescription, { ...UNKNOWN_ANIMAL, ...input });
    const attempt = { scope: `POST /animals:${userId}`, key };
    const spent = await this.allowance.spendAnimal({ userId }, attempt);
    const { resourceId } = await this.allowance.use(spent, () =>
      this.idempotency.once({ ...attempt, body: input }, async (tx) => {
        await holdActiveAccount(tx, userId);
        await this.allowance.assertRoomForAnimal(tx, { userId });
        return this.records.createFromFields(tx, description, userId);
      }),
    );
    return this.owned.get(userId, resourceId);
  }

  /** The reports already made keep their own copy, so they do not change. */
  async update(userId: string, animalId: string, changes: UpdateAnimal): Promise<AnimalDto> {
    await this.prisma.$transaction(async (tx) => {
      const animal = await this.owned.lock(tx, userId, animalId);
      await tx.animal.update({
        where: { id: animalId },
        data: editDescription(descriptionOf(animal), changes),
      });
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
        removed.push(...(await anonymizeReports(tx, { animalId })));
        removed.push(...(await anonymizeAnimal(tx, animalId)));
      }
      return removed;
    });
    await this.owned.deleteUnusedFiles(storageKeys);
  }
}
