import { Inject, Injectable } from '@nestjs/common';
import { DiscoveryService } from '@nestjs/core';
import { PinoLogger } from 'nestjs-pino';
import { sightingsOfAccount } from '../common/account-sightings.js';
import { AppError } from '../common/app-error.js';
import { CONTACT_CRYPTO } from '../common/ports/contact-crypto.port.js';
import type { ContactCrypto } from '../common/ports/contact-crypto.port.js';
import { ErasureStepProvider } from '../common/ports/erasure-step.port.js';
import type { ErasureStep } from '../common/ports/erasure-step.port.js';
import type { Tx } from '../common/ports/tx.js';
import { PrismaService } from '../database/prisma.service.js';

export interface DeletionPreview {
  reports: number;
  sightings: number;
  animals: number;
  zones: number;
  /** Shelters that would be left with nobody to run them, and be frozen. */
  sheltersLosingLastMember: { id: string; name: string }[];
}

@Injectable()
export class AccountService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly discovery: DiscoveryService,
    private readonly logger: PinoLogger,
    @Inject(CONTACT_CRYPTO) private readonly crypto: ContactCrypto,
  ) {}

  async preview(userId: string): Promise<DeletionPreview> {
    const theirs = await sightingsOfAccount(this.prisma, this.crypto, userId);
    const [reports, sightings, animals, zones, sheltersLosingLastMember] = await Promise.all([
      this.prisma.lostReport.count({ where: { ownerUserId: userId } }),
      this.prisma.sighting.count({ where: theirs }),
      this.prisma.animalOwner.count({ where: { userId } }),
      this.prisma.alertZone.count({ where: { userId } }),
      this.lastMemberOf(this.prisma, userId),
    ]);
    return { reports, sightings, animals, zones, sheltersLosingLastMember };
  }

  /** Every step runs in one transaction: the account goes whole or not at all. */
  async delete(userId: string, confirmFreeze: boolean): Promise<void> {
    const steps = this.steps();
    await this.prisma.$transaction(
      async (tx) => {
        // A second deletion of the same account waits here and then finds nothing.
        const [user] = await tx.$queryRaw<{ id: string }[]>`
          SELECT id FROM users WHERE id = ${userId}::uuid AND status = 'ACTIVE' FOR UPDATE`;
        if (!user) throw new AppError('UNAUTHORIZED', 401);

        // Two members leaving at once must not both think the other one stays.
        await tx.$queryRaw`
          SELECT s.id FROM shelters s
          JOIN shelter_members m ON m.shelter_id = s.id
          WHERE m.user_id = ${userId}::uuid AND m.status = 'ACTIVE'
          ORDER BY s.id FOR UPDATE OF s`;
        const orphaned = await this.lastMemberOf(tx, userId);
        if (orphaned.length > 0 && !confirmFreeze) {
          throw new AppError('LAST_SHELTER_MEMBER', 409, orphaned);
        }

        for (const step of steps) await step.erase(tx, userId);
      },
      { timeout: 30_000 },
    );
    this.logger.info({ userId }, 'Account deleted');
  }

  /** The steps the modules registered, in the order they declare. */
  private steps(): ErasureStep[] {
    return this.discovery
      .getProviders({ metadataKey: ErasureStepProvider.KEY })
      .map((provider) => provider.instance as ErasureStep)
      .sort((a, b) => a.order - b.order);
  }

  private lastMemberOf(tx: Tx, userId: string): Promise<{ id: string; name: string }[]> {
    return tx.shelter.findMany({
      where: {
        members: {
          some: { userId, status: 'ACTIVE' },
          none: { status: 'ACTIVE', userId: { not: userId } },
        },
      },
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    });
  }
}
