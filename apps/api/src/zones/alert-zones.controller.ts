import { alertZoneSchema, createAlertZoneSchema, updateAlertZoneSchema } from '@huellas/shared';
import type { AlertZone, CreateAlertZone, UpdateAlertZone } from '@huellas/shared';
import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import type { SessionUser } from '../common/ports/session.port.js';
import { CurrentUser, SignedIn } from '../common/session.js';
import { Respond, ZodPipe } from '../common/validation.js';
import { idempotencyKey } from '../idempotency/index.js';
import { AlertZonesService } from './alert-zones.service.js';

const id = new ZodPipe(z.uuid());

@Controller('v1/alert-zones')
@SignedIn()
export class AlertZonesController {
  constructor(private readonly zones: AlertZonesService) {}

  @Get()
  @Respond(z.array(alertZoneSchema))
  list(@CurrentUser() user: SessionUser): Promise<AlertZone[]> {
    return this.zones.list(user.userId);
  }

  @Post()
  @Respond(alertZoneSchema)
  create(
    @CurrentUser() user: SessionUser,
    @Req() request: Request,
    @Body(new ZodPipe(createAlertZoneSchema)) body: CreateAlertZone,
  ): Promise<AlertZone> {
    return this.zones.create(user.userId, idempotencyKey(request), body);
  }

  @Patch(':id')
  @Respond(alertZoneSchema)
  update(
    @CurrentUser() user: SessionUser,
    @Param('id', id) zoneId: string,
    @Body(new ZodPipe(updateAlertZoneSchema)) body: UpdateAlertZone,
  ): Promise<AlertZone> {
    return this.zones.update(user.userId, zoneId, body);
  }

  @Delete(':id')
  @HttpCode(204)
  delete(@CurrentUser() user: SessionUser, @Param('id', id) zoneId: string): Promise<void> {
    return this.zones.delete(user.userId, zoneId);
  }
}
