import { Body, Controller, HttpCode, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import { RequireReauth } from '../auth/index.js';
import type { SessionContext } from '../auth/index.js';
import { CurrentUser, SignedIn } from '../common/session.js';
import { ZodPipe } from '../common/validation.js';
import { BeforeSecondFactor } from './admin.guard.js';
import { SecondFactorService } from './second-factor.service.js';

const totp = z.strictObject({ code: z.string().regex(/^\d{6}$/) });
/** Six digits, or a recovery code. */
const anyCode = z.strictObject({ code: z.string().trim().max(40) });

/** `AdminGuard` guards these too, through their path. */
@Controller('v1/admin/second-factor')
@SignedIn()
export class SecondFactorController {
  constructor(private readonly factors: SecondFactorService) {}

  /**
   * Whoever adds the authenticator is asked for their email again, the first time
   * too: there is nothing else to ask for yet.
   */
  @Post('enroll')
  @HttpCode(200)
  @BeforeSecondFactor()
  @RequireReauth()
  enroll(@CurrentUser() session: SessionContext) {
    return this.factors.enroll(session);
  }

  @Post('confirm')
  @HttpCode(204)
  @BeforeSecondFactor()
  async confirm(
    @Req() request: Request,
    @CurrentUser() session: SessionContext,
    @Body(new ZodPipe(totp)) body: z.output<typeof totp>,
  ): Promise<void> {
    await this.factors.confirm(request, session, body.code);
  }

  @Post('verify')
  @HttpCode(204)
  @BeforeSecondFactor()
  async verify(
    @Req() request: Request,
    @CurrentUser() session: SessionContext,
    @Body(new ZodPipe(anyCode)) body: z.output<typeof anyCode>,
  ): Promise<void> {
    await this.factors.verify(request, session, body.code);
  }
}
