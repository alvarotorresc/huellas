import {
  animalSchema,
  createAnimalSchema,
  PHOTO_MAX_BYTES,
  photoSchema,
  photoUpdateSchema,
  photoUploadSchema,
  updateAnimalSchema,
} from '@huellas/shared';
import type { AnimalDto, CreateAnimal, PhotoDto, PhotoUpdate, UpdateAnimal } from '@huellas/shared';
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
import type { SessionUser } from '../common/ports/session.port.js';
import { CurrentUser, SignedIn } from '../common/session.js';
import { Respond, ZodPipe } from '../common/validation.js';
import { idempotencyKey } from '../idempotency/index.js';
import { AnimalPhotosService } from './animal-photos.service.js';
import { AnimalsService } from './animals.service.js';
import { OwnedAnimals } from './owned-animals.js';

const id = new ZodPipe(z.uuid());

/** The profiles of the signed-in person. Nobody sees or touches another's. */
@Controller('v1/animals')
@SignedIn()
export class AnimalsController {
  constructor(
    private readonly animals: AnimalsService,
    private readonly photos: AnimalPhotosService,
    private readonly owned: OwnedAnimals,
  ) {}

  @Get()
  @Respond(z.array(animalSchema))
  list(@CurrentUser() user: SessionUser): Promise<AnimalDto[]> {
    return this.owned.list(user.userId);
  }

  @Post()
  @Respond(animalSchema)
  create(
    @CurrentUser() user: SessionUser,
    @Req() request: Request,
    @Body(new ZodPipe(createAnimalSchema)) body: CreateAnimal,
  ): Promise<AnimalDto> {
    return this.animals.create(user.userId, idempotencyKey(request), body);
  }

  @Get(':id')
  @Respond(animalSchema)
  get(@CurrentUser() user: SessionUser, @Param('id', id) animalId: string): Promise<AnimalDto> {
    return this.owned.get(user.userId, animalId);
  }

  @Patch(':id')
  @Respond(animalSchema)
  update(
    @CurrentUser() user: SessionUser,
    @Param('id', id) animalId: string,
    @Body(new ZodPipe(updateAnimalSchema)) body: UpdateAnimal,
  ): Promise<AnimalDto> {
    return this.animals.update(user.userId, animalId, body);
  }

  @Delete(':id')
  @HttpCode(204)
  delete(@CurrentUser() user: SessionUser, @Param('id', id) animalId: string): Promise<void> {
    return this.animals.delete(user.userId, animalId);
  }

  @Post(':id/photos')
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: PHOTO_MAX_BYTES, files: 1, fields: 2 } }),
  )
  @Respond(photoSchema)
  addPhoto(
    @CurrentUser() user: SessionUser,
    @Req() request: Request,
    @Param('id', id) animalId: string,
    @Body(new ZodPipe(photoUploadSchema)) body: z.output<typeof photoUploadSchema>,
    @UploadedFile() file?: { buffer: Buffer },
  ): Promise<PhotoDto> {
    if (!file) throw new AppError('VALIDATION_ERROR', 400, [{ field: 'file', code: 'required' }]);
    return this.photos.add(user.userId, animalId, idempotencyKey(request), {
      file: file.buffer,
      ...body,
    });
  }

  @Patch(':id/photos/:photoId')
  @Respond(photoSchema)
  updatePhoto(
    @CurrentUser() user: SessionUser,
    @Param('id', id) animalId: string,
    @Param('photoId', id) photoId: string,
    @Body(new ZodPipe(photoUpdateSchema)) body: PhotoUpdate,
  ): Promise<PhotoDto> {
    return this.photos.update(user.userId, animalId, photoId, body);
  }

  @Delete(':id/photos/:photoId')
  @HttpCode(204)
  deletePhoto(
    @CurrentUser() user: SessionUser,
    @Param('id', id) animalId: string,
    @Param('photoId', id) photoId: string,
  ): Promise<void> {
    return this.photos.delete(user.userId, animalId, photoId);
  }
}
