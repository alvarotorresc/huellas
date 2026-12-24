import { deletionPreviewSchema } from '@huellas/shared';
import type { DeletionPreview } from '@huellas/shared';
import { Body, Controller, Delete, Get, HttpCode, Res } from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import { RequireReauth, RequireSecondFactorFromAdmin, SessionService } from '../auth/index.js';
import type { SessionContext } from '../auth/index.js';
import { CurrentUser, SignedIn } from '../common/session.js';
import { Respond, ZodPipe } from '../common/validation.js';
import { AccountService } from './account.service.js';

const deletion = z.strictObject({ confirmFreeze: z.boolean().default(false) }).prefault({});

@Controller('v1/me')
export class AccountController {
  constructor(
    private readonly account: AccountService,
    private readonly sessions: SessionService,
  ) {}

  @Get('deletion-preview')
  @SignedIn()
  @Respond(deletionPreviewSchema)
  preview(@CurrentUser() { userId }: SessionContext): Promise<DeletionPreview> {
    return this.account.preview(userId);
  }

  @Delete()
  @HttpCode(204)
  @RequireReauth()
  @RequireSecondFactorFromAdmin()
  async delete(
    @CurrentUser() { userId }: SessionContext,
    @Body(new ZodPipe(deletion)) body: z.output<typeof deletion>,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    await this.account.delete(userId, body.confirmFreeze);
    this.sessions.clearCookie(response);
  }
}
