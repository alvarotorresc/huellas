// Who may act for a shelter. A transaction that writes holds the account first,
// then the shelter and then what the shelter holds, the order an account deletion
// takes them in. A member removed meanwhile is therefore removed either before the
// membership is read or after the action is done, never in between.
import { isShelterPublic } from '@huellas/shared';
import { Injectable } from '@nestjs/common';
import { AppError } from '../common/app-error.js';
import { holdActiveAccount } from '../common/held-account.js';
import type { Tx } from '../common/ports/tx.js';
import { shelterInput } from '../common/views/public-sighting.js';
import type { Prisma } from '../generated/prisma/client.js';

export const SHELTER_WITH_VERIFICATION = {
  verification: { select: { status: true } },
} as const satisfies Prisma.ShelterInclude;

export type ShelterRow = Prisma.ShelterGetPayload<{ include: typeof SHELTER_WITH_VERIFICATION }>;

/** Everything its profile says, for the pages that show it. */
export const SHELTER_PROFILE = {
  ...SHELTER_WITH_VERIFICATION,
  needs: { select: { title: true, detail: true }, orderBy: { position: 'asc' } },
} as const satisfies Prisma.ShelterInclude;

export type ShelterProfileRow = Prisma.ShelterGetPayload<{ include: typeof SHELTER_PROFILE }>;

/** `UPDATE` while its members or its state change, `SHARE` for everything else. */
export async function lockShelter(tx: Tx, shelterId: string, mode: 'SHARE' | 'UPDATE') {
  if (mode === 'UPDATE') {
    await tx.$queryRaw`SELECT 1 FROM shelters WHERE id = ${shelterId}::uuid FOR UPDATE`;
  } else {
    await tx.$queryRaw`SELECT 1 FROM shelters WHERE id = ${shelterId}::uuid FOR SHARE`;
  }
}

/** Verified, not revoked and not frozen: what it takes to act and to be seen. */
export const isOperating = (shelter: ShelterRow) => isShelterPublic(shelterInput(shelter));

@Injectable()
export class ShelterAccess {
  /**
   * The shelter, if the person is one of its members. Anybody else is told that it
   * does not exist.
   */
  async member(tx: Tx, userId: string, shelterId: string): Promise<ShelterRow> {
    const shelter = await tx.shelter.findFirst({
      where: { id: shelterId, members: { some: { userId, status: 'ACTIVE' } } },
      include: SHELTER_WITH_VERIFICATION,
    });
    if (!shelter) throw new AppError('NOT_FOUND', 404);
    return shelter;
  }

  /** The same, for what only a shelter that is operating may do. */
  async operatingMember(tx: Tx, userId: string, shelterId: string): Promise<ShelterRow> {
    const shelter = await this.member(tx, userId, shelterId);
    if (!isOperating(shelter)) throw new AppError('FORBIDDEN', 403);
    return shelter;
  }

  /** Holds the account and the shelter until the commit. */
  async lock(
    tx: Tx,
    userId: string,
    shelterId: string,
    mode: 'SHARE' | 'UPDATE' = 'SHARE',
  ): Promise<ShelterRow> {
    await holdActiveAccount(tx, userId);
    await lockShelter(tx, shelterId, mode);
    return this.member(tx, userId, shelterId);
  }

  async lockOperating(tx: Tx, userId: string, shelterId: string): Promise<ShelterRow> {
    await holdActiveAccount(tx, userId);
    await lockShelter(tx, shelterId, 'SHARE');
    return this.operatingMember(tx, userId, shelterId);
  }
}
