import { notificationDestinationSchema } from '@huellas/shared';
import type { NotificationDestination } from '@huellas/shared';
import { Controller, Get, HttpCode, Inject, Param, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import { SESSION_PORT } from '../common/ports/session.port.js';
import type { SessionPort } from '../common/ports/session.port.js';
import { Respond, ZodPipe } from '../common/validation.js';
import { Destinations } from './destinations.js';

const id = new ZodPipe(z.uuid());

/** The address that emails and pushes link to. */
@Controller('v1/notifications')
export class DestinationsController {
  constructor(
    private readonly destinations: Destinations,
    @Inject(SESSION_PORT) private readonly sessions: SessionPort,
  ) {}

  @Get(':id')
  @Respond(notificationDestinationSchema)
  async get(
    @Req() request: Request,
    @Param('id', id) notificationId: string,
  ): Promise<NotificationDestination> {
    return this.destinations.of(notificationId, await this.sessions.authenticate(request));
  }

  @Post(':id/opened')
  @HttpCode(204)
  async opened(@Req() request: Request, @Param('id', id) notificationId: string): Promise<void> {
    await this.destinations.opened(notificationId, await this.sessions.authenticate(request));
  }
}
