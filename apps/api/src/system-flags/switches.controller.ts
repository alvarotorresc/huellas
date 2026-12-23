import {
  serviceStatusSchema,
  setSignupsSchema,
  signupWaitlistSchema,
  switchesSchema,
} from '@huellas/shared';
import type { ServiceStatus, SetSignups, SignupWaitlist, Switches } from '@huellas/shared';
import { Body, Controller, Get, HttpCode, Post, Put, Req } from '@nestjs/common';
import type { Request } from 'express';
import { NoStore } from '../common/no-store.js';
import type { SessionUser } from '../common/ports/session.port.js';
import { CurrentUser, SignedIn } from '../common/session.js';
import { Respond, ZodPipe } from '../common/validation.js';
import { SignupsService } from './signups.service.js';

@Controller('v1')
@NoStore()
export class StatusController {
  constructor(private readonly signups: SignupsService) {}

  @Get('status')
  @Respond(serviceStatusSchema)
  async status(): Promise<ServiceStatus> {
    return { signupsPaused: await this.signups.paused() };
  }

  @Post('signup-waitlist')
  @HttpCode(202)
  async wait(
    @Req() request: Request,
    @Body(new ZodPipe(signupWaitlistSchema)) { email, captcha }: SignupWaitlist,
  ): Promise<object> {
    await this.signups.wait(request, email, captcha);
    return {};
  }
}

/** Behind the administrator guard: the path holds `admin`. */
@Controller('v1/admin/system-flags')
@SignedIn()
@NoStore()
export class AdminSwitchesController {
  constructor(private readonly signups: SignupsService) {}

  @Get()
  @Respond(switchesSchema)
  switches(@CurrentUser() admin: SessionUser): Promise<Switches> {
    return this.signups.switches(admin.userId);
  }

  @Put('signups')
  @HttpCode(204)
  set(
    @CurrentUser() admin: SessionUser,
    @Body(new ZodPipe(setSignupsSchema)) { paused }: SetSignups,
  ): Promise<void> {
    return this.signups.set(admin.userId, paused);
  }
}
