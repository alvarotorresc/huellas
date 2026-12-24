import {
  authorSightingSchema,
  createdSightingSchema,
  createSightingUploadSchema,
  linkSightingSchema,
  PHOTO_MAX_BYTES,
  photoUploadSchema,
  updateSightingSchema,
} from '@huellas/shared';
import type {
  AuthorSighting,
  CreatedSighting,
  LinkSighting,
  UpdateSighting,
} from '@huellas/shared';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Put,
  Req,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Request } from 'express';
import { z } from 'zod';
import { AppError } from '../common/app-error.js';
import { NoStore } from '../common/no-store.js';
import { SESSION_PORT } from '../common/ports/session.port.js';
import type { SessionPort } from '../common/ports/session.port.js';
import { Respond, ZodPipe } from '../common/validation.js';
import { idempotencyKey } from '../idempotency/index.js';
import { AuthorSightings } from './author-sightings.js';
import { OwnSightingsService } from './own-sightings.service.js';
import { PublishSightingService } from './publish-sighting.service.js';
import { SightingAccess } from './sighting-access.js';

const id = new ZodPipe(z.uuid());

const onePhoto = (fields: number) =>
  FileInterceptor('photo', { limits: { fileSize: PHOTO_MAX_BYTES, files: 1, fields } });

interface Upload {
  buffer: Buffer;
}

/** Publishing is open to anybody. Everything else is for the author alone. */
@Controller('v1/sightings')
@NoStore()
export class SightingsController {
  constructor(
    private readonly publishing: PublishSightingService,
    private readonly own: OwnSightingsService,
    private readonly authored: AuthorSightings,
    private readonly access: SightingAccess,
    @Inject(SESSION_PORT) private readonly sessions: SessionPort,
  ) {}

  @Post()
  @UseInterceptors(onePhoto(1))
  @Respond(createdSightingSchema)
  async publish(
    @Req() request: Request,
    @Body(new ZodPipe(createSightingUploadSchema))
    { data }: z.output<typeof createSightingUploadSchema>,
    @UploadedFile() photo?: Upload,
  ): Promise<CreatedSighting> {
    const session = await this.sessions.authenticate(request);
    return this.publishing.publish({
      userId: session?.userId ?? null,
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
  }

  @Get(':id')
  @Respond(authorSightingSchema)
  async get(@Req() request: Request, @Param('id', id) sightingId: string): Promise<AuthorSighting> {
    await this.access.assert(request, sightingId);
    return this.authored.get(sightingId);
  }

  @Post(':id/links')
  @HttpCode(200)
  @Respond(authorSightingSchema)
  async link(
    @Req() request: Request,
    @Param('id', id) sightingId: string,
    @Body(new ZodPipe(linkSightingSchema)) body: LinkSighting,
  ): Promise<AuthorSighting> {
    await this.access.assert(request, sightingId);
    return this.own.link(sightingId, body.reportCodes);
  }

  @Patch(':id')
  @Respond(authorSightingSchema)
  async update(
    @Req() request: Request,
    @Param('id', id) sightingId: string,
    @Body(new ZodPipe(updateSightingSchema)) body: UpdateSighting,
  ): Promise<AuthorSighting> {
    await this.access.assert(request, sightingId);
    return this.own.update(sightingId, body);
  }

  @Post(':id/close')
  @HttpCode(200)
  @Respond(authorSightingSchema)
  async close(
    @Req() request: Request,
    @Param('id', id) sightingId: string,
  ): Promise<AuthorSighting> {
    await this.access.assert(request, sightingId);
    return this.own.close(sightingId);
  }

  @Post(':id/renew')
  @HttpCode(200)
  @Respond(authorSightingSchema)
  async renew(
    @Req() request: Request,
    @Param('id', id) sightingId: string,
  ): Promise<AuthorSighting> {
    await this.access.assert(request, sightingId);
    return this.own.renew(sightingId);
  }

  @Put(':id/photo')
  @UseInterceptors(onePhoto(2))
  @Respond(authorSightingSchema)
  async setPhoto(
    @Req() request: Request,
    @Param('id', id) sightingId: string,
    @Body(new ZodPipe(photoUploadSchema)) body: z.output<typeof photoUploadSchema>,
    @UploadedFile() photo?: Upload,
  ): Promise<AuthorSighting> {
    await this.access.assert(request, sightingId);
    if (!photo) throw new AppError('VALIDATION_ERROR', 400, [{ field: 'photo', code: 'required' }]);
    return this.own.setPhoto(sightingId, { file: photo.buffer, ...body });
  }

  @Delete(':id/photo')
  @HttpCode(204)
  async deletePhoto(@Req() request: Request, @Param('id', id) sightingId: string): Promise<void> {
    await this.access.assert(request, sightingId);
    await this.own.deletePhoto(sightingId);
  }
}
