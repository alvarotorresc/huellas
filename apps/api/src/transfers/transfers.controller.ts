import {
  acceptTransferSchema,
  handoverSchema,
  requestTransferSchema,
  shelterTransferSchema,
  transferSchema,
} from '@huellas/shared';
import type {
  AcceptTransfer,
  Handover,
  RequestTransfer,
  ShelterTransfer,
  Transfer,
} from '@huellas/shared';
import { Body, Controller, Get, HttpCode, Param, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import { NoStore } from '../common/no-store.js';
import type { SessionUser } from '../common/ports/session.port.js';
import { CurrentUser, SignedIn } from '../common/session.js';
import { Respond, ZodPipe } from '../common/validation.js';
import { idempotencyKey } from '../idempotency/index.js';
import { SightingAccess } from '../sightings/sighting-access.js';
import { SightingTransfersService } from './sighting-transfers.service.js';

const id = new ZodPipe(z.uuid());

/** Whoever reported asks, with their account or with the token of their link. */
@Controller('v1/sightings')
@NoStore()
export class TransferRequestsController {
  constructor(
    private readonly transfers: SightingTransfersService,
    private readonly access: SightingAccess,
  ) {}

  /** What has been asked about the sighting, the last first. */
  @Get(':id/transfers')
  @Respond(z.array(transferSchema))
  async asked(@Req() request: Request, @Param('id', id) sightingId: string): Promise<Transfer[]> {
    await this.access.assert(request, sightingId);
    return this.transfers.ofSighting(sightingId);
  }

  @Post(':id/transfers')
  @Respond(transferSchema)
  async request(
    @Req() request: Request,
    @Param('id', id) sightingId: string,
    @Body(new ZodPipe(requestTransferSchema)) { shelterId }: RequestTransfer,
  ): Promise<Transfer> {
    await this.access.assert(request, sightingId);
    return this.transfers.request(sightingId, shelterId);
  }
}

/** The receiving side. */
@Controller('v1')
@SignedIn()
@NoStore()
export class ShelterTransfersController {
  constructor(private readonly transfers: SightingTransfersService) {}

  @Get('shelters/:id/transfers')
  @Respond(z.array(shelterTransferSchema))
  list(
    @CurrentUser() user: SessionUser,
    @Param('id', id) shelterId: string,
  ): Promise<ShelterTransfer[]> {
    return this.transfers.ofShelter(user.userId, shelterId);
  }

  @Post('shelters/:id/transfers/handover')
  @Respond(shelterTransferSchema)
  handover(
    @CurrentUser() user: SessionUser,
    @Req() request: Request,
    @Param('id', id) shelterId: string,
    @Body(new ZodPipe(handoverSchema)) body: Handover,
  ): Promise<ShelterTransfer> {
    return this.transfers.handover(user.userId, idempotencyKey(request), shelterId, body);
  }

  @Post('transfers/:id/accept')
  @HttpCode(200)
  @Respond(shelterTransferSchema)
  accept(
    @CurrentUser() user: SessionUser,
    @Param('id', id) transferId: string,
    @Body(new ZodPipe(acceptTransferSchema)) { version }: AcceptTransfer,
  ): Promise<ShelterTransfer> {
    return this.transfers.resolve(user.userId, transferId, { status: 'ACCEPTED', version });
  }

  @Post('transfers/:id/reject')
  @HttpCode(200)
  @Respond(shelterTransferSchema)
  reject(
    @CurrentUser() user: SessionUser,
    @Param('id', id) transferId: string,
  ): Promise<ShelterTransfer> {
    return this.transfers.resolve(user.userId, transferId, { status: 'REJECTED' });
  }
}
