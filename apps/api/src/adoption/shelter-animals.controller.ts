import {
  createShelterAnimalSchema,
  interestSchema,
  PHOTO_MAX_BYTES,
  photoSchema,
  photoUpdateSchema,
  photoUploadSchema,
  shelterAnimalSchema,
  transferCodeRequestSchema,
  transferCodeSchema,
  updateShelterAnimalSchema,
} from '@huellas/shared';
import type {
  CreateShelterAnimal,
  Interest,
  PhotoDto,
  PhotoUpdate,
  ShelterAnimal,
  TransferCode,
  TransferCodeRequest,
  UpdateShelterAnimal,
} from '@huellas/shared';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Req,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Request } from 'express';
import { z } from 'zod';
import { AppError } from '../common/app-error.js';
import { NoStore } from '../common/no-store.js';
import type { SessionUser } from '../common/ports/session.port.js';
import { CurrentUser, SignedIn } from '../common/session.js';
import { Respond, ZodPipe } from '../common/validation.js';
import { idempotencyKey } from '../idempotency/index.js';
import { HandoverService } from './handover.service.js';
import { ShelterAnimalsService } from './shelter-animals.service.js';

const id = new ZodPipe(z.uuid());

@Controller('v1/shelters/:id/animals')
@SignedIn()
@NoStore()
export class ShelterAnimalsController {
  constructor(
    private readonly animals: ShelterAnimalsService,
    private readonly handover: HandoverService,
  ) {}

  @Get()
  @Respond(z.array(shelterAnimalSchema))
  list(
    @CurrentUser() user: SessionUser,
    @Param('id', id) shelterId: string,
  ): Promise<ShelterAnimal[]> {
    return this.animals.list(user.userId, shelterId);
  }

  @Post()
  @Respond(shelterAnimalSchema)
  create(
    @CurrentUser() user: SessionUser,
    @Req() request: Request,
    @Param('id', id) shelterId: string,
    @Body(new ZodPipe(createShelterAnimalSchema)) body: CreateShelterAnimal,
  ): Promise<ShelterAnimal> {
    return this.animals.create(user.userId, shelterId, idempotencyKey(request), body);
  }

  @Patch(':animalId')
  @Respond(shelterAnimalSchema)
  update(
    @CurrentUser() user: SessionUser,
    @Param('id', id) shelterId: string,
    @Param('animalId', id) animalId: string,
    @Body(new ZodPipe(updateShelterAnimalSchema)) body: UpdateShelterAnimal,
  ): Promise<ShelterAnimal> {
    return this.animals.update(user.userId, shelterId, animalId, body);
  }

  @Post(':animalId/photos')
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: PHOTO_MAX_BYTES, files: 1, fields: 2 } }),
  )
  @Respond(photoSchema)
  addPhoto(
    @CurrentUser() user: SessionUser,
    @Req() request: Request,
    @Param('id', id) shelterId: string,
    @Param('animalId', id) animalId: string,
    @Body(new ZodPipe(photoUploadSchema)) body: z.output<typeof photoUploadSchema>,
    @UploadedFile() file?: { buffer: Buffer },
  ): Promise<PhotoDto> {
    if (!file) throw new AppError('VALIDATION_ERROR', 400, [{ field: 'file', code: 'required' }]);
    return this.animals.addPhoto(user.userId, shelterId, animalId, idempotencyKey(request), {
      file: file.buffer,
      ...body,
    });
  }

  @Patch(':animalId/photos/:photoId')
  @Respond(photoSchema)
  updatePhoto(
    @CurrentUser() user: SessionUser,
    @Param('id', id) shelterId: string,
    @Param('animalId', id) animalId: string,
    @Param('photoId', id) photoId: string,
    @Body(new ZodPipe(photoUpdateSchema)) body: PhotoUpdate,
  ): Promise<PhotoDto> {
    return this.animals.updatePhoto(user.userId, shelterId, animalId, photoId, body);
  }

  @Delete(':animalId/photos/:photoId')
  @HttpCode(204)
  deletePhoto(
    @CurrentUser() user: SessionUser,
    @Param('id', id) shelterId: string,
    @Param('animalId', id) animalId: string,
    @Param('photoId', id) photoId: string,
  ): Promise<void> {
    return this.animals.deletePhoto(user.userId, shelterId, animalId, photoId);
  }

  @Post(':animalId/transfer-code')
  @HttpCode(200)
  @Respond(transferCodeSchema)
  transferCode(
    @CurrentUser() user: SessionUser,
    @Param('id', id) shelterId: string,
    @Param('animalId', id) animalId: string,
    @Body(new ZodPipe(transferCodeRequestSchema)) { adopterEmail }: TransferCodeRequest,
  ): Promise<TransferCode> {
    return this.handover.issue(user.userId, shelterId, animalId, adopterEmail);
  }

  @Get(':animalId/interests')
  @Respond(z.array(interestSchema))
  interests(
    @CurrentUser() user: SessionUser,
    @Param('id', id) shelterId: string,
    @Param('animalId', id) animalId: string,
  ): Promise<Interest[]> {
    return this.animals.interests(user.userId, shelterId, animalId);
  }
}
