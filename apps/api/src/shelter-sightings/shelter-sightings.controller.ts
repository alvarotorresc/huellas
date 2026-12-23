import {
  PHOTO_MAX_BYTES,
  shelterSightingSchema,
  shelterSightingsQuerySchema,
  shelterSightingUploadSchema,
} from '@huellas/shared';
import type { ShelterSighting } from '@huellas/shared';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  Req,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Request } from 'express';
import { z } from 'zod';
import { NoStore } from '../common/no-store.js';
import type { SessionUser } from '../common/ports/session.port.js';
import { CurrentUser, SignedIn } from '../common/session.js';
import { Respond, ZodPipe } from '../common/validation.js';
import { idempotencyKey } from '../idempotency/index.js';
import { ShelterPanelService } from './panel.service.js';
import { PublishShelterSightingService } from './publish.service.js';

const id = new ZodPipe(z.uuid());

@Controller('v1/shelters/:id/sightings')
@SignedIn()
@NoStore()
export class ShelterSightingsController {
  constructor(
    private readonly publishing: PublishShelterSightingService,
    private readonly panel: ShelterPanelService,
  ) {}

  @Post()
  @UseInterceptors(
    FileInterceptor('photo', { limits: { fileSize: PHOTO_MAX_BYTES, files: 1, fields: 1 } }),
  )
  @Respond(shelterSightingSchema)
  async publish(
    @CurrentUser() user: SessionUser,
    @Req() request: Request,
    @Param('id', id) shelterId: string,
    @Body(new ZodPipe(shelterSightingUploadSchema))
    { data }: z.output<typeof shelterSightingUploadSchema>,
    @UploadedFile() photo?: { buffer: Buffer },
  ): Promise<ShelterSighting> {
    const sightingId = await this.publishing.publish({
      userId: user.userId,
      shelterId,
      request,
      idempotencyKey: idempotencyKey(request),
      data,
      upload: photo && {
        file: photo.buffer,
        focalX: data.focal?.x ?? 0.5,
        focalY: data.focal?.y ?? 0.5,
        sensitive: data.sensitive ?? false,
      },
    });
    return this.panel.one(user.userId, shelterId, sightingId);
  }

  @Get()
  @Respond(z.array(shelterSightingSchema))
  list(
    @CurrentUser() user: SessionUser,
    @Param('id', id) shelterId: string,
    @Query(new ZodPipe(shelterSightingsQuerySchema))
    { withMatches }: z.output<typeof shelterSightingsQuerySchema>,
  ): Promise<ShelterSighting[]> {
    return this.panel.list(user.userId, shelterId, withMatches);
  }

  @Post(':sightingId/close')
  @HttpCode(200)
  @Respond(shelterSightingSchema)
  close(
    @CurrentUser() user: SessionUser,
    @Param('id', id) shelterId: string,
    @Param('sightingId', id) sightingId: string,
  ): Promise<ShelterSighting> {
    return this.panel.close(user.userId, shelterId, sightingId);
  }
}
