// Asking to be a shelter, and what the administrator decides about it.
import { canTransition, machines } from '@huellas/shared';
import type {
  Shelter,
  Verification,
  VerificationRequestInput,
  VerificationStatus,
} from '@huellas/shared';
import { Inject, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/index.js';
import { AppError } from '../common/app-error.js';
import { holdActiveAccount } from '../common/held-account.js';
import { GEO_QUERIES } from '../common/ports/geo-queries.port.js';
import type { GeoQueries } from '../common/ports/geo-queries.port.js';
import { NOTIFICATION_PORT } from '../common/ports/notification.port.js';
import type { NotificationPort, NotificationRecipient } from '../common/ports/notification.port.js';
import type { ShelterModeration } from '../common/ports/shelter-moderation.port.js';
import type { Tx } from '../common/ports/tx.js';
import { PrismaService } from '../database/prisma.service.js';
import type { VerificationRequest } from '../generated/prisma/client.js';
import { IdempotencyService } from '../idempotency/index.js';
import { withdrawIncomingTransfers } from '../transfers/transfer-notices.js';
import { IdentityChanges } from './identity-changes.service.js';
import { lockShelter, SHELTER_WITH_VERIFICATION } from './shelter-access.js';
import { toShelter, toVerification } from './views.js';

const columnsOf = (input: VerificationRequestInput) => ({
  organisationName: input.organisationName,
  organisationKind: input.organisationKind,
  taxId: input.taxId ?? null,
  address: input.address,
  lat: input.location.lat,
  lng: input.location.lng,
  contactEmail: input.contactEmail,
  contactPhone: input.contactPhone ?? null,
  website: input.website ?? null,
  socialLinks: input.socialLinks ?? [],
});

/** Holds the request until the commit. */
async function lockRequest(tx: Tx, id: string): Promise<VerificationRequest> {
  await tx.$queryRaw`SELECT 1 FROM verification_requests WHERE id = ${id}::uuid FOR UPDATE`;
  const request = await tx.verificationRequest.findUnique({ where: { id } });
  if (!request) throw new AppError('NOT_FOUND', 404);
  return request;
}

function assertMayBecome(request: VerificationRequest, to: VerificationStatus): void {
  if (!canTransition(machines.verification, request.status, to, 'ADMIN')) {
    throw new AppError('INVALID_TRANSITION', 409);
  }
}

@Injectable()
export class VerificationService implements ShelterModeration {
  constructor(
    private readonly prisma: PrismaService,
    private readonly idempotency: IdempotencyService,
    private readonly audit: AuditService,
    private readonly changes: IdentityChanges,
    @Inject(GEO_QUERIES) private readonly geo: GeoQueries,
    @Inject(NOTIFICATION_PORT) private readonly notifications: NotificationPort,
  ) {}

  async request(
    userId: string,
    key: string,
    input: VerificationRequestInput,
  ): Promise<Verification> {
    await this.assertInActiveCountry(input);
    const { resourceId } = await this.idempotency.once(
      { scope: `POST /verification-requests:${userId}`, key, body: input },
      async (tx) => {
        await holdActiveAccount(tx, userId);
        // A second pending one is refused by the database.
        const { id } = await tx.verificationRequest.create({
          data: { requesterUserId: userId, ...columnsOf(input) },
          select: { id: true },
        });
        return id;
      },
    );
    return this.own(userId, resourceId);
  }

  /** Newest first. */
  async mine(userId: string): Promise<Verification[]> {
    const requests = await this.prisma.verificationRequest.findMany({
      where: { requesterUserId: userId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    return requests.map(toVerification);
  }

  /** Corrects a rejected request and puts it back in the queue. */
  async resubmit(
    userId: string,
    id: string,
    input: VerificationRequestInput,
  ): Promise<Verification> {
    await this.assertInActiveCountry(input);
    await this.prisma.$transaction(async (tx) => {
      await holdActiveAccount(tx, userId);
      const request = await lockRequest(tx, id);
      if (request.requesterUserId !== userId) throw new AppError('NOT_FOUND', 404);
      if (!canTransition(machines.verification, request.status, 'REQUESTED', 'USER')) {
        throw new AppError('NOT_REJECTED', 409);
      }
      await tx.verificationRequest.update({
        where: { id },
        data: {
          ...columnsOf(input),
          status: 'REQUESTED',
          rejectionReason: null,
          resolvedAt: null,
          createdAt: new Date(),
        },
      });
    });
    return this.own(userId, id);
  }

  /**
   * What is waiting for an answer, the longest first: new shelters and changes of
   * verified ones. It shows who asks and how to reach them, so reading it is
   * written down.
   */
  async queue(adminUserId: string): Promise<Verification[]> {
    return this.prisma.$transaction(async (tx) => {
      const requests = await tx.verificationRequest.findMany({
        where: { status: 'REQUESTED' },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      });
      const changes = await this.changes.queue(tx);
      const waiting = [...requests.map(toVerification), ...changes];
      await this.audit.record(tx, {
        adminUserId,
        action: 'VERIFICATION_QUEUE_VIEWED',
        targetType: 'VERIFICATION',
        details: { requests: waiting.length },
      });
      return waiting.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    });
  }

  /** The shelter is born with whoever asked as its first member. */
  async approve(adminUserId: string, id: string, version: string): Promise<Verification> {
    if (await this.changes.isChange(id)) return this.changes.approve(adminUserId, id, version);
    await this.prisma.$transaction(async (tx) => {
      const { requesterUserId } = await lockRequesterFirst(tx, id);
      const request = await lockRequest(tx, id);
      assertMayBecome(request, 'APPROVED');
      // Turned down and sent again since it was read, it says something else.
      if (toVerification(request).version !== version) {
        throw new AppError('CONTENT_CHANGED', 409);
      }

      const shelter = await tx.shelter.create({
        data: {
          name: request.organisationName,
          kind: request.organisationKind,
          address: request.address,
          lat: request.lat,
          lng: request.lng,
          publicEmail: request.contactEmail,
          publicPhone: request.contactPhone,
          members: {
            create: { userId: requesterUserId, status: 'ACTIVE', joinedAt: new Date() },
          },
        },
        select: { id: true },
      });
      await this.resolve(tx, request, { status: 'APPROVED', shelterId: shelter.id });
      await this.tell(tx, id, 'approved', { userId: requesterUserId });
      await this.record(tx, adminUserId, 'VERIFICATION_APPROVED', id);
    });
    return this.one(id);
  }

  async reject(adminUserId: string, id: string, reason: string): Promise<Verification> {
    if (await this.changes.isChange(id)) return this.changes.reject(adminUserId, id, reason);
    await this.prisma.$transaction(async (tx) => {
      const { requesterUserId } = await lockRequesterFirst(tx, id);
      const request = await lockRequest(tx, id);
      assertMayBecome(request, 'REJECTED');

      await this.resolve(tx, request, { status: 'REJECTED', rejectionReason: reason });
      await this.tell(tx, id, 'rejected', { userId: requesterUserId });
      await this.record(tx, adminUserId, 'VERIFICATION_REJECTED', id, reason);
    });
    return this.one(id);
  }

  /**
   * Everything of the shelter leaves public at once. Its animals stay where they
   * are, for the administration to look at one by one.
   */
  async revoke(adminUserId: string, id: string, reason: string): Promise<Verification> {
    await this.prisma.$transaction((tx) => this.revokeIn(tx, adminUserId, id, reason));
    return this.one(id);
  }

  async revokeShelter(
    tx: Tx,
    adminUserId: string,
    shelterId: string,
    reason: string,
  ): Promise<void> {
    const request = await tx.verificationRequest.findUnique({
      where: { shelterId },
      select: { id: true },
    });
    if (!request) throw new AppError('NOT_FOUND', 404);
    await this.revokeIn(tx, adminUserId, request.id, reason);
  }

  private async revokeIn(tx: Tx, adminUserId: string, id: string, reason: string): Promise<void> {
    const found = await tx.verificationRequest.findUnique({ where: { id } });
    if (!found) throw new AppError('NOT_FOUND', 404);
    // Waits for whatever a member is doing right now, before the request is held.
    // Their accounts come first, as deleting one takes them.
    if (found.shelterId) {
      await tx.$queryRaw`
        SELECT 1 FROM users WHERE id IN (
          SELECT user_id FROM shelter_members
          WHERE shelter_id = ${found.shelterId}::uuid AND status = 'ACTIVE'
        ) ORDER BY id FOR SHARE`;
      await lockShelter(tx, found.shelterId, 'UPDATE');
    }
    const request = await lockRequest(tx, id);
    assertMayBecome(request, 'REVOKED');

    const shelterId = request.shelterId!;
    await this.resolve(tx, request, { status: 'REVOKED', revocationReason: reason });
    await withdrawIncomingTransfers(tx, this.notifications, shelterId);
    await tx.shelterChange.updateMany({
      where: { shelterId, status: 'REQUESTED' },
      data: { status: 'REJECTED', rejectionReason: reason, resolvedAt: new Date(), askedBy: {} },
    });
    await tx.shelterMember.deleteMany({ where: { shelterId, status: 'INVITED' } });

    const members = await tx.shelterMember.findMany({
      where: { shelterId, status: 'ACTIVE' },
      select: { userId: true },
    });
    await this.tell(tx, id, 'revoked', { shelterId });
    for (const { userId } of members) {
      await this.tell(tx, id, 'revoked', { userId: userId! });
    }
    await this.record(tx, adminUserId, 'VERIFICATION_REVOKED', id, reason);
  }

  /** Nothing brings a frozen shelter back but this: active first, then the invitation. */
  async reactivate(adminUserId: string, shelterId: string, inviteEmail: string): Promise<Shelter> {
    await this.prisma.$transaction(async (tx) => {
      await lockShelter(tx, shelterId, 'UPDATE');
      const shelter = await tx.shelter.findUnique({ where: { id: shelterId } });
      if (!shelter) throw new AppError('NOT_FOUND', 404);
      if (!canTransition(machines.shelter, shelter.status, 'ACTIVE', 'ADMIN')) {
        throw new AppError('NOT_FROZEN', 409);
      }
      await tx.shelter.update({ where: { id: shelterId }, data: { status: 'ACTIVE' } });
      const member = await tx.shelterMember.create({
        data: { shelterId, invitedEmail: inviteEmail, invitedByUserId: adminUserId },
        select: { id: true },
      });
      const user = await tx.user.findUnique({
        where: { email: inviteEmail },
        select: { id: true },
      });
      await this.notifications.notify(tx, {
        key: 'SHELTER_MEMBER_INVITE',
        recipient: user ? { userId: user.id } : null,
        entity: { type: 'MEMBERSHIP', id: member.id },
      });
      await this.audit.record(tx, {
        adminUserId,
        action: 'SHELTER_REACTIVATED',
        targetType: 'SHELTER',
        targetId: shelterId,
      });
    });
    const shelter = await this.prisma.shelter.findUniqueOrThrow({
      where: { id: shelterId },
      include: SHELTER_WITH_VERIFICATION,
    });
    return toShelter(shelter);
  }

  private async one(id: string): Promise<Verification> {
    return toVerification(
      await this.prisma.verificationRequest.findUniqueOrThrow({ where: { id } }),
    );
  }

  private async own(userId: string, id: string): Promise<Verification> {
    const request = await this.prisma.verificationRequest.findFirst({
      where: { id, requesterUserId: userId },
    });
    if (!request) throw new AppError('NOT_FOUND', 404);
    return toVerification(request);
  }

  private async assertInActiveCountry({ location }: VerificationRequestInput): Promise<void> {
    if (!(await this.geo.countryAt(this.prisma, location))) {
      throw new AppError('OUTSIDE_ACTIVE_COUNTRY', 400);
    }
  }

  private resolve(
    tx: Tx,
    { id }: VerificationRequest,
    data: {
      status: VerificationStatus;
      shelterId?: string;
      rejectionReason?: string;
      revocationReason?: string;
    },
  ) {
    return tx.verificationRequest.update({
      where: { id },
      data: { ...data, resolvedAt: new Date() },
    });
  }

  private tell(
    tx: Tx,
    requestId: string,
    variant: 'approved' | 'rejected' | 'revoked',
    recipient: NotificationRecipient,
  ): Promise<void> {
    return this.notifications.notify(tx, {
      key: 'VERIFICATION_RESOLVED',
      recipient,
      entity: { type: 'VERIFICATION', id: requestId },
      // A request can be turned down more than once, and approved ones revoked.
      occurrence: `${variant}-${Date.now()}`,
      params: { variant },
    });
  }

  private record(tx: Tx, adminUserId: string, action: string, targetId: string, reason?: string) {
    return this.audit.record(tx, {
      adminUserId,
      action,
      targetType: 'VERIFICATION',
      targetId,
      reason,
    });
  }
}

/** The account before the request, as deleting an account takes them. */
async function lockRequesterFirst(tx: Tx, id: string): Promise<{ requesterUserId: string }> {
  const request = await tx.verificationRequest.findUnique({
    where: { id },
    select: { requesterUserId: true },
  });
  if (!request) throw new AppError('NOT_FOUND', 404);
  await tx.$queryRaw`SELECT 1 FROM users WHERE id = ${request.requesterUserId}::uuid FOR SHARE`;
  return request;
}
