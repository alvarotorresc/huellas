// Who runs a shelter. Its members are all equal: any of them invites, and any of
// them leaves or removes another. Their addresses are never public.
import type { MemberInvitation, ShelterMember } from '@huellas/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { PinoLogger } from 'nestjs-pino';
import { takeAllowance } from '../common/allowance.js';
import { AppError } from '../common/app-error.js';
import { holdActiveAccount } from '../common/held-account.js';
import { NOTIFICATION_PORT } from '../common/ports/notification.port.js';
import type { NotificationPort } from '../common/ports/notification.port.js';
import type { Tx } from '../common/ports/tx.js';
import { PrismaService } from '../database/prisma.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { RateLimitService } from '../rate-limit/index.js';
import { freezeShelter } from './freeze.js';
import { cutOff } from './mailboxes.js';
import {
  isOperating,
  lockShelter,
  SHELTER_WITH_VERIFICATION,
  ShelterAccess,
} from './shelter-access.js';

/** An invitation is an email to any address, so a shelter sends a bounded number. */
export const INVITATION_LIMIT = { bucket: 'shelter-invite', limit: 20, windowSeconds: 24 * 3600 };

const WITH_ADDRESS = { user: { select: { email: true } } } as const;
type MemberRow = Prisma.ShelterMemberGetPayload<{ include: typeof WITH_ADDRESS }>;

/** `lucia@example.org` as `lu***@example.org`. */
export function maskEmail(email: string): string {
  const [local = '', domain = ''] = email.split('@');
  return `${local.slice(0, local.length > 2 ? 2 : 1)}***@${domain}`;
}

function toMember(member: MemberRow, viewerUserId: string): ShelterMember {
  const you = member.userId === viewerUserId;
  return {
    id: member.id,
    status: member.status === 'INVITED' ? 'INVITED' : 'ACTIVE',
    email: maskEmail(member.user?.email ?? member.invitedEmail ?? ''),
    you,
    since: (member.joinedAt ?? member.invitedAt).toISOString(),
  };
}

@Injectable()
export class MembersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: ShelterAccess,
    private readonly limits: RateLimitService,
    private readonly logger: PinoLogger,
    @Inject(NOTIFICATION_PORT) private readonly notifications: NotificationPort,
  ) {}

  async list(userId: string, shelterId: string): Promise<ShelterMember[]> {
    await this.access.member(this.prisma, userId, shelterId);
    const members = await this.prisma.shelterMember.findMany({
      where: { shelterId, status: { not: 'REMOVED' } },
      include: WITH_ADDRESS,
      orderBy: [{ invitedAt: 'asc' }, { id: 'asc' }],
    });
    return members.map((member) => toMember(member, userId));
  }

  async invite(
    request: Request,
    userId: string,
    shelterId: string,
    email: string,
  ): Promise<ShelterMember> {
    // Nothing is spent by somebody who may not invite.
    await this.access.operatingMember(this.prisma, userId, shelterId);
    await takeAllowance(this.limits, this.logger, request, [
      { rule: INVITATION_LIMIT, subject: shelterId },
    ]);
    const member = await this.prisma.$transaction(async (tx) => {
      await this.access.lockOperating(tx, userId, shelterId);
      const invited = await tx.user.findUnique({ where: { email }, select: { id: true } });
      if (invited && (await this.isMember(tx, shelterId, invited.id))) {
        throw new AppError('ALREADY_MEMBER', 409);
      }
      // A second invitation of the same address is refused by the database.
      const created = await tx.shelterMember.create({
        data: { shelterId, invitedEmail: email, invitedByUserId: userId },
        include: WITH_ADDRESS,
      });
      await this.notifications.notify(tx, {
        key: 'SHELTER_MEMBER_INVITE',
        recipient: invited ? { userId: invited.id } : null,
        entity: { type: 'MEMBERSHIP', id: created.id },
      });
      return created;
    });
    return toMember(member, userId);
  }

  /** The invitations waiting for the address the person signs in with. */
  async invitations(userId: string): Promise<MemberInvitation[]> {
    const email = await this.emailOf(this.prisma, userId);
    const found = await this.prisma.shelterMember.findMany({
      where: { invitedEmail: email, status: 'INVITED' },
      include: { shelter: { include: SHELTER_WITH_VERIFICATION } },
      orderBy: { invitedAt: 'asc' },
    });
    return found
      .filter((invitation) => isOperating(invitation.shelter))
      .map(({ id, shelterId, shelter, invitedAt }) => ({
        id,
        shelterId,
        shelterName: shelter.name,
        invitedAt: invitedAt.toISOString(),
      }));
  }

  /** Only the person with the invited address joins. Accepting again changes nothing. */
  async accept(userId: string, invitationId: string): Promise<ShelterMember> {
    const member = await this.prisma.$transaction(async (tx) => {
      await holdActiveAccount(tx, userId);
      const notFound = new AppError('NOT_FOUND', 404);
      const found = await tx.shelterMember.findUnique({ where: { id: invitationId } });
      if (!found) throw notFound;
      await lockShelter(tx, found.shelterId, 'UPDATE');

      const invitation = await tx.shelterMember.findUnique({
        where: { id: invitationId },
        include: { ...WITH_ADDRESS, shelter: { include: SHELTER_WITH_VERIFICATION } },
      });
      if (invitation?.status === 'ACTIVE' && invitation.userId === userId) return invitation;
      const email = await this.emailOf(tx, userId);
      if (invitation?.status !== 'INVITED' || invitation.invitedEmail !== email) throw notFound;
      if (!isOperating(invitation.shelter)) throw new AppError('SHELTER_NOT_AVAILABLE', 409);
      if (await this.isMember(tx, invitation.shelterId, userId)) {
        throw new AppError('ALREADY_MEMBER', 409);
      }
      return tx.shelterMember.update({
        where: { id: invitationId },
        // The account has the address now.
        data: { userId, status: 'ACTIVE', joinedAt: new Date(), invitedEmail: null },
        include: WITH_ADDRESS,
      });
    });
    return toMember(member, userId);
  }

  /**
   * Leaves, removes a colleague or takes back an invitation. Whoever leaves last is
   * told first, and the shelter is frozen if they go ahead.
   */
  async remove(
    userId: string,
    shelterId: string,
    memberId: string,
    confirmFreeze: boolean,
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const shelter = await this.access.lock(tx, userId, shelterId, 'UPDATE');
      const target = await tx.shelterMember.findFirst({ where: { id: memberId, shelterId } });
      if (!target) throw new AppError('NOT_FOUND', 404);
      if (target.status === 'REMOVED') return;
      if (target.status === 'INVITED') {
        await tx.shelterMember.delete({ where: { id: memberId } });
        return;
      }

      const others = await tx.shelterMember.count({
        where: { shelterId, status: 'ACTIVE', id: { not: memberId } },
      });
      if (others === 0 && !confirmFreeze) {
        throw new AppError('LAST_SHELTER_MEMBER', 409, [{ id: shelterId, name: shelter.name }]);
      }
      await tx.shelterMember.update({
        where: { id: memberId },
        data: { status: 'REMOVED', removedAt: new Date(), invitedEmail: null },
      });
      if (target.userId) await cutOff(tx, shelterId, target.userId);
      if (others === 0) await freezeShelter(tx, this.notifications, shelterId);
    });
  }

  private async isMember(tx: Tx, shelterId: string, userId: string): Promise<boolean> {
    const found = await tx.shelterMember.count({
      where: { shelterId, userId, status: 'ACTIVE' },
    });
    return found > 0;
  }

  private async emailOf(tx: Tx, userId: string): Promise<string> {
    const { email } = await tx.user.findUniqueOrThrow({
      where: { id: userId },
      select: { email: true },
    });
    // An account without an address has no invitations: this matches none.
    return email ?? '';
  }
}
