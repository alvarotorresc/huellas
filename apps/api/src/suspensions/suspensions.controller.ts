import { createSuspensionSchema, suspensionSchema } from '@huellas/shared';
import type { CreateSuspension, Suspension } from '@huellas/shared';
import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { z } from 'zod';
import { NoStore } from '../common/no-store.js';
import type { SessionUser } from '../common/ports/session.port.js';
import { CurrentUser, SignedIn } from '../common/session.js';
import { Respond, ZodPipe } from '../common/validation.js';
import { SuspensionsService } from './suspensions.service.js';

/** Behind the administrator guard: the path holds `admin`. */
@Controller('v1/admin/suspensions')
@SignedIn()
@NoStore()
export class SuspensionsController {
  constructor(private readonly suspensions: SuspensionsService) {}

  @Get()
  @Respond(z.array(suspensionSchema))
  list(@CurrentUser() admin: SessionUser): Promise<Suspension[]> {
    return this.suspensions.list(admin.userId);
  }

  @Post()
  @Respond(suspensionSchema)
  create(
    @CurrentUser() admin: SessionUser,
    @Body(new ZodPipe(createSuspensionSchema)) body: CreateSuspension,
  ): Promise<Suspension> {
    return this.suspensions.create(admin.userId, body);
  }

  @Post(':id/lift')
  @HttpCode(200)
  @Respond(suspensionSchema)
  lift(
    @CurrentUser() admin: SessionUser,
    @Param('id', new ZodPipe(z.uuid())) id: string,
  ): Promise<Suspension> {
    return this.suspensions.lift(admin.userId, id);
  }
}
