import {
  adminReasonSchema,
  approveVerificationSchema,
  reactivateShelterSchema,
  shelterSchema,
  verificationRequestSchema,
  verificationSchema,
} from '@huellas/shared';
import type {
  AdminReason,
  ApproveVerification,
  ReactivateShelter,
  Shelter,
  Verification,
  VerificationRequestInput,
} from '@huellas/shared';
import { Body, Controller, Get, HttpCode, Param, Post, Put, Req } from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import { NoStore } from '../common/no-store.js';
import type { SessionUser } from '../common/ports/session.port.js';
import { CurrentUser, SignedIn } from '../common/session.js';
import { Respond, ZodPipe } from '../common/validation.js';
import { idempotencyKey } from '../idempotency/index.js';
import { VerificationService } from './verification.service.js';

const id = new ZodPipe(z.uuid());

@Controller('v1/verification-requests')
@SignedIn()
@NoStore()
export class VerificationController {
  constructor(private readonly verifications: VerificationService) {}

  @Post()
  @Respond(verificationSchema)
  request(
    @CurrentUser() user: SessionUser,
    @Req() request: Request,
    @Body(new ZodPipe(verificationRequestSchema)) body: VerificationRequestInput,
  ): Promise<Verification> {
    return this.verifications.request(user.userId, idempotencyKey(request), body);
  }

  @Get('mine')
  @Respond(z.array(verificationSchema))
  mine(@CurrentUser() user: SessionUser): Promise<Verification[]> {
    return this.verifications.mine(user.userId);
  }

  @Put(':id')
  @Respond(verificationSchema)
  resubmit(
    @CurrentUser() user: SessionUser,
    @Param('id', id) requestId: string,
    @Body(new ZodPipe(verificationRequestSchema)) body: VerificationRequestInput,
  ): Promise<Verification> {
    return this.verifications.resubmit(user.userId, requestId, body);
  }
}

/** Behind the administrator guard: the path holds `admin`. */
@Controller('v1/admin')
@SignedIn()
@NoStore()
export class AdminVerificationController {
  constructor(private readonly verifications: VerificationService) {}

  @Get('verification-requests')
  @Respond(z.array(verificationSchema))
  queue(@CurrentUser() user: SessionUser): Promise<Verification[]> {
    return this.verifications.queue(user.userId);
  }

  @Post('verification-requests/:id/approve')
  @HttpCode(200)
  @Respond(verificationSchema)
  approve(
    @CurrentUser() user: SessionUser,
    @Param('id', id) requestId: string,
    @Body(new ZodPipe(approveVerificationSchema)) { version }: ApproveVerification,
  ): Promise<Verification> {
    return this.verifications.approve(user.userId, requestId, version);
  }

  @Post('verification-requests/:id/reject')
  @HttpCode(200)
  @Respond(verificationSchema)
  reject(
    @CurrentUser() user: SessionUser,
    @Param('id', id) requestId: string,
    @Body(new ZodPipe(adminReasonSchema)) { reason }: AdminReason,
  ): Promise<Verification> {
    return this.verifications.reject(user.userId, requestId, reason);
  }

  @Post('verification-requests/:id/revoke')
  @HttpCode(200)
  @Respond(verificationSchema)
  revoke(
    @CurrentUser() user: SessionUser,
    @Param('id', id) requestId: string,
    @Body(new ZodPipe(adminReasonSchema)) { reason }: AdminReason,
  ): Promise<Verification> {
    return this.verifications.revoke(user.userId, requestId, reason);
  }

  @Post('shelters/:id/reactivate')
  @HttpCode(200)
  @Respond(shelterSchema)
  reactivate(
    @CurrentUser() user: SessionUser,
    @Param('id', id) shelterId: string,
    @Body(new ZodPipe(reactivateShelterSchema)) { inviteEmail }: ReactivateShelter,
  ): Promise<Shelter> {
    return this.verifications.reactivate(user.userId, shelterId, inviteEmail);
  }
}
