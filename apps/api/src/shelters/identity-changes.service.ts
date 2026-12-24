// The name, the kind and the public contact of a verified shelter say who it is.
// A member asks to change them and the administrator decides; until then the
// shelter is seen as it was.
import type { Shelter, Verification } from '@huellas/shared';
import { Inject, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/index.js';
import { AppError } from '../common/app-error.js';
import { NOTIFICATION_PORT } from '../common/ports/notification.port.js';
import type { NotificationPort } from '../common/ports/notification.port.js';
import type { Tx } from '../common/ports/tx.js';
import { PrismaService } from '../database/prisma.service.js';
import type { Prisma, ShelterChange } from '../generated/prisma/client.js';
import { FIELDS, identityOf } from './asked-identity.js';
import type { AskedBy, Identity } from './asked-identity.js';
import { dropStrangers } from './mailboxes.js';
import { isOperating, lockShelter, SHELTER_WITH_VERIFICATION } from './shelter-access.js';
import { versioned } from './views.js';

/** What is waiting, as the members of the shelter read it. */
export const toPendingChange = (change: ShelterChange): Shelter['pendingChange'] => ({
  ...identityOf(change),
  requestedAt: change.createdAt.toISOString(),
});

const CHANGE_WITH_SHELTER = {
  shelter: { include: { verification: true } },
} as const satisfies Prisma.ShelterChangeInclude;

type ChangeRow = Prisma.ShelterChangeGetPayload<{ include: typeof CHANGE_WITH_SHELTER }>;

@Injectable()
export class IdentityChanges {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    @Inject(NOTIFICATION_PORT) private readonly notifications: NotificationPort,
  ) {}

  pending(tx: Tx, shelterId: string): Promise<ShelterChange | null> {
    return tx.shelterChange.findFirst({ where: { shelterId, status: 'REQUESTED' } });
  }

  /**
   * Puts in the queue whatever differs from what is published, on top of what was
   * already waiting. A value sent as it is published asks for nothing. The caller
   * holds the shelter for writing.
   */
  async propose(
    tx: Tx,
    userId: string,
    shelter: Identity & { id: string },
    changes: Partial<Identity>,
  ): Promise<void> {
    const differs = FIELDS.filter(
      (field) => changes[field] !== undefined && changes[field] !== shelter[field],
    );
    if (differs.length === 0) return;

    const waiting = await this.pending(tx, shelter.id);
    const before: Identity = waiting ?? shelter;
    // Saying again what is already waiting does not make it theirs.
    const theirs = differs.filter((field) => changes[field] !== before[field]);
    if (theirs.length === 0) return;
    const wanted = identityOf({
      ...before,
      ...Object.fromEntries(theirs.map((field) => [field, changes[field]])),
    });
    const askedBy: AskedBy = {
      ...(waiting?.askedBy as AskedBy | undefined),
      ...Object.fromEntries(theirs.map((field) => [field, userId])),
    };
    const data = { ...wanted, askedBy, requestedByUserId: userId, createdAt: new Date() };
    if (waiting) {
      await tx.shelterChange.update({ where: { id: waiting.id }, data });
      return;
    }
    await tx.shelterChange.create({
      data: {
        ...data,
        shelterId: shelter.id,
        previousName: shelter.name,
        previousKind: shelter.kind,
        previousPublicEmail: shelter.publicEmail,
        previousPublicPhone: shelter.publicPhone,
      },
    });
  }

  /** A phone taken away does not come back with the approval of something else. */
  async forgetPhone(tx: Tx, shelterId: string): Promise<void> {
    await tx.shelterChange.updateMany({
      where: { shelterId, status: 'REQUESTED' },
      data: { publicPhone: null },
    });
  }

  /** The members take back what they asked. */
  async withdraw(tx: Tx, shelterId: string): Promise<void> {
    await tx.shelterChange.deleteMany({ where: { shelterId, status: 'REQUESTED' } });
  }

  /** The changes waiting, as requests of verification, with what is published today. */
  async queue(tx: Tx): Promise<Verification[]> {
    const changes = await tx.shelterChange.findMany({
      where: { status: 'REQUESTED' },
      include: CHANGE_WITH_SHELTER,
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    return changes.map((change) => this.view(change));
  }

  async isChange(id: string): Promise<boolean> {
    return (await this.prisma.shelterChange.count({ where: { id } })) > 0;
  }

  async approve(adminUserId: string, id: string, version: string): Promise<Verification> {
    await this.prisma.$transaction(async (tx) => {
      const { change, shelter } = await this.lock(tx, id);
      if (!isOperating(shelter)) throw new AppError('SHELTER_NOT_AVAILABLE', 409);
      const current = await tx.shelterChange.findUniqueOrThrow({
        where: { id },
        include: CHANGE_WITH_SHELTER,
      });
      if (this.view(current).version !== version) throw new AppError('CONTENT_CHANGED', 409);
      await tx.shelter.update({ where: { id: shelter.id }, data: identityOf(change) });
      await dropStrangers(tx, shelter.id);
      await this.resolve(tx, change, {
        status: 'APPROVED',
        previousName: shelter.name,
        previousKind: shelter.kind,
        previousPublicEmail: shelter.publicEmail,
        previousPublicPhone: shelter.publicPhone,
      });
      await this.tell(tx, change, 'changeApproved');
      await this.record(tx, adminUserId, 'SHELTER_CHANGE_APPROVED', change.shelterId);
    });
    return this.one(id);
  }

  async reject(adminUserId: string, id: string, reason: string): Promise<Verification> {
    await this.prisma.$transaction(async (tx) => {
      const { change } = await this.lock(tx, id);
      await this.resolve(tx, change, { status: 'REJECTED', rejectionReason: reason });
      await this.tell(tx, change, 'changeRejected');
      await this.record(tx, adminUserId, 'SHELTER_CHANGE_REJECTED', change.shelterId, reason);
    });
    return this.one(id);
  }

  private async lock(tx: Tx, id: string) {
    const found = await tx.shelterChange.findUniqueOrThrow({ where: { id } });
    await lockShelter(tx, found.shelterId, 'UPDATE');
    // Read again once held: a member may have changed or withdrawn it.
    const change = await tx.shelterChange.findUnique({ where: { id } });
    if (change?.status !== 'REQUESTED') throw new AppError('INVALID_TRANSITION', 409);
    const shelter = await tx.shelter.findUniqueOrThrow({
      where: { id: change.shelterId },
      include: SHELTER_WITH_VERIFICATION,
    });
    return { change, shelter };
  }

  private async resolve(
    tx: Tx,
    { id }: ShelterChange,
    data: Partial<Omit<ShelterChange, 'id' | 'askedBy'>>,
  ): Promise<void> {
    await tx.shelterChange.update({
      where: { id },
      // Once answered, nothing is left to take back.
      data: { ...data, askedBy: {}, resolvedAt: new Date() },
    });
  }

  /** Every member hears it, so that none of them can move the contact quietly. */
  private async tell(
    tx: Tx,
    change: ShelterChange,
    variant: 'changeApproved' | 'changeRejected',
  ): Promise<void> {
    const { shelterId } = change;
    const { id } = await tx.verificationRequest.findUniqueOrThrow({ where: { shelterId } });
    const members = await tx.shelterMember.findMany({
      where: { shelterId, status: 'ACTIVE' },
      select: { userId: true },
    });
    for (const recipient of [{ shelterId }, ...members.map((m) => ({ userId: m.userId! }))]) {
      await this.notifications.notify(tx, {
        key: 'VERIFICATION_RESOLVED',
        recipient,
        entity: { type: 'VERIFICATION', id },
        occurrence: `${variant}-${change.id}`,
        params: { variant, changeId: change.id },
      });
    }
  }

  private record(tx: Tx, adminUserId: string, action: string, targetId: string, reason?: string) {
    return this.audit.record(tx, {
      adminUserId,
      action,
      targetType: 'SHELTER',
      targetId,
      reason,
    });
  }

  private async one(id: string): Promise<Verification> {
    const change = await this.prisma.shelterChange.findUniqueOrThrow({
      where: { id },
      include: CHANGE_WITH_SHELTER,
    });
    return this.view(change);
  }

  private view(change: ChangeRow): Verification {
    const { shelter } = change;
    const { taxId, website, socialLinks } = shelter.verification!;
    return versioned({
      id: change.id,
      status: change.status,
      organisationName: change.name,
      organisationKind: change.kind,
      taxId,
      address: shelter.address,
      location: { lat: shelter.lat, lng: shelter.lng },
      contactEmail: change.publicEmail,
      contactPhone: change.publicPhone,
      website,
      socialLinks,
      rejectionReason: change.rejectionReason,
      revocationReason: null,
      shelterId: change.shelterId,
      createdAt: change.createdAt.toISOString(),
      resolvedAt: change.resolvedAt?.toISOString() ?? null,
      current: identityOf(
        change.status === 'APPROVED'
          ? {
              name: change.previousName,
              kind: change.previousKind,
              publicEmail: change.previousPublicEmail,
              publicPhone: change.previousPublicPhone,
            }
          : shelter,
      ),
    });
  }
}
