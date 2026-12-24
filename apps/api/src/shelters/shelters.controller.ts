// The panel of a shelter: its profile and its members.
import {
  inviteMemberSchema,
  memberInvitationSchema,
  removeMemberSchema,
  shelterMemberSchema,
  shelterSchema,
  updateShelterSchema,
} from '@huellas/shared';
import type {
  InviteMember,
  MemberInvitation,
  RemoveMember,
  Shelter,
  ShelterMember,
  UpdateShelter,
} from '@huellas/shared';
import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import { RequireReauth } from '../auth/index.js';
import { NoStore } from '../common/no-store.js';
import type { SessionUser } from '../common/ports/session.port.js';
import { CurrentUser, SignedIn } from '../common/session.js';
import { Respond, ZodPipe } from '../common/validation.js';
import { MembersService } from './members.service.js';
import { ProfileService } from './profile.service.js';

const id = new ZodPipe(z.uuid());

@Controller('v1')
@SignedIn()
@NoStore()
export class SheltersController {
  constructor(
    private readonly profiles: ProfileService,
    private readonly members: MembersService,
  ) {}

  @Get('shelters/:id')
  @Respond(shelterSchema)
  get(@CurrentUser() user: SessionUser, @Param('id', id) shelterId: string): Promise<Shelter> {
    return this.profiles.get(user.userId, shelterId);
  }

  @Patch('shelters/:id')
  @Respond(shelterSchema)
  update(
    @CurrentUser() user: SessionUser,
    @Param('id', id) shelterId: string,
    @Body(new ZodPipe(updateShelterSchema)) body: UpdateShelter,
  ): Promise<Shelter> {
    return this.profiles.update(user.userId, shelterId, body);
  }

  @Delete('shelters/:id/pending-change')
  @Respond(shelterSchema)
  withdrawChange(
    @CurrentUser() user: SessionUser,
    @Param('id', id) shelterId: string,
  ): Promise<Shelter> {
    return this.profiles.withdrawChange(user.userId, shelterId);
  }

  @Get('shelters/:id/members')
  @Respond(z.array(shelterMemberSchema))
  list(
    @CurrentUser() user: SessionUser,
    @Param('id', id) shelterId: string,
  ): Promise<ShelterMember[]> {
    return this.members.list(user.userId, shelterId);
  }

  @Post('shelters/:id/members')
  @RequireReauth()
  @Respond(shelterMemberSchema)
  invite(
    @CurrentUser() user: SessionUser,
    @Req() request: Request,
    @Param('id', id) shelterId: string,
    @Body(new ZodPipe(inviteMemberSchema)) { email }: InviteMember,
  ): Promise<ShelterMember> {
    return this.members.invite(request, user.userId, shelterId, email);
  }

  @Delete('shelters/:id/members/:memberId')
  @RequireReauth()
  @HttpCode(204)
  remove(
    @CurrentUser() user: SessionUser,
    @Param('id', id) shelterId: string,
    @Param('memberId', id) memberId: string,
    @Body(new ZodPipe(removeMemberSchema)) { confirmFreeze }: RemoveMember,
  ): Promise<void> {
    return this.members.remove(user.userId, shelterId, memberId, confirmFreeze ?? false);
  }

  @Get('member-invitations')
  @Respond(z.array(memberInvitationSchema))
  invitations(@CurrentUser() user: SessionUser): Promise<MemberInvitation[]> {
    return this.members.invitations(user.userId);
  }

  @Post('member-invitations/:id/accept')
  @HttpCode(200)
  @Respond(shelterMemberSchema)
  accept(
    @CurrentUser() user: SessionUser,
    @Param('id', id) invitationId: string,
  ): Promise<ShelterMember> {
    return this.members.accept(user.userId, invitationId);
  }
}
