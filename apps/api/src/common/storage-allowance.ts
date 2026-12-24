// What one account, or one shelter, may put on the disk of the photos: so much a
// day, and so much in all. A full disk stops new accounts, so nobody gets to fill
// it alone.
import { Injectable } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import { PrismaService } from '../database/prisma.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { LIMITS, QUOTAS, RateLimitService } from '../rate-limit/index.js';
import type { Rule } from '../rate-limit/index.js';
import { AppError } from './app-error.js';
import type { Tx } from './ports/tx.js';

/** Whom the profile or the picture is counted for. */
export type Holder = { userId: string } | { shelterId: string };

const subjectOf = (holder: Holder) => ('userId' in holder ? holder.userId : holder.shelterId);

/** The request that creates something, which spends nothing when it is repeated. */
export interface Attempt {
  scope: string;
  key: string;
}

@Injectable()
export class StorageAllowance {
  constructor(
    private readonly prisma: PrismaService,
    private readonly limits: RateLimitService,
    private readonly logger: PinoLogger,
  ) {}

  /** One profile of the day. Returns what to give back if none comes to exist. */
  spendAnimal(holder: Holder, attempt: Attempt): Promise<bigint[]> {
    const rule = 'userId' in holder ? LIMITS.animalPerAccount : LIMITS.animalPerShelter;
    return this.spend(rule, holder, attempt);
  }

  /** The same for one photo. */
  spendPhoto(holder: Holder, attempt: Attempt): Promise<bigint[]> {
    const rule = 'userId' in holder ? LIMITS.photoPerAccount : LIMITS.photoPerShelter;
    return this.spend(rule, holder, attempt);
  }

  /** Runs what creates it, and gives the day's unit back if nothing new came of it. */
  async use<T extends { replayed: boolean }>(spent: bigint[], create: () => Promise<T>) {
    let used = false;
    try {
      const made = await create();
      used = !made.replayed;
      return made;
    } finally {
      if (!used && spent.length > 0) await this.limits.forget({ ids: spent });
    }
  }

  async assertRoomForAnimal(tx: Tx, holder: Holder): Promise<void> {
    const personal = 'userId' in holder;
    const held = await tx.animal.count({
      where: {
        anonymizedAt: null,
        ...(personal
          ? { owners: { some: { userId: holder.userId } } }
          : { shelterId: holder.shelterId }),
      },
    });
    const max = personal ? QUOTAS.animalsPerAccount : QUOTAS.animalsPerShelter;
    if (held >= max) throw new AppError('ANIMAL_LIMIT_REACHED', 409);
  }

  /** `sightings` is off for the one picture that a loss cannot be published without. */
  async assertRoomForPhoto(tx: Tx, holder: Holder, { sightings = true } = {}): Promise<void> {
    const personal = 'userId' in holder;
    const where: Prisma.PhotoWhereInput = personal
      ? {
          OR: [
            { animal: { owners: { some: { userId: holder.userId } } } },
            { lostReport: { ownerUserId: holder.userId } },
            // What a shelter publishes is not the member's own.
            ...(sightings ? [{ sighting: { authorUserId: holder.userId, shelterId: null } }] : []),
          ],
        }
      : { animal: { shelterId: holder.shelterId } };
    const held = await tx.photo.findMany({
      where,
      distinct: ['storageKey'],
      select: { storageKey: true },
    });
    const max = personal ? QUOTAS.picturesPerAccount : QUOTAS.picturesPerShelter;
    if (held.length >= max) throw new AppError('PHOTO_LIMIT_REACHED', 409);
  }

  private async spend(rule: Rule, holder: Holder, { scope, key }: Attempt): Promise<bigint[]> {
    const done = await this.prisma.idempotencyKey.count({
      where: { scope, key, resourceId: { not: null }, expiresAt: { gt: new Date() } },
    });
    if (done > 0) return [];

    const spent = await this.limits.consume([{ rule, subject: subjectOf(holder) }]);
    if (spent.ok) return spent.ids;
    this.logger.warn({ bucket: spent.bucket }, 'Rate limit reached');
    throw new AppError('TOO_MANY_REQUESTS', 429);
  }
}
