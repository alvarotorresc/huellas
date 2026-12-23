import {
  animalSchema,
  closeLostReportSchema,
  createLostReportSchema,
  ownerLostReportSchema,
  ownerPhoneRemovedSchema,
  ownerPhoneSchema,
  PHOTO_MAX_BYTES,
  photoSchema,
  photoUpdateSchema,
  photoUploadSchema,
  updatedLostReportSchema,
  updateLostReportSchema,
} from '@huellas/shared';
import type {
  AnimalDto,
  CloseLostReport,
  CreateLostReport,
  OwnerLostReport,
  OwnerPhone,
  PhotoDto,
  PhotoUpdate,
  UpdatedLostReport,
  UpdateLostReport,
} from '@huellas/shared';
import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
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
import { RequireReauth } from '../auth/index.js';
import { AppError } from '../common/app-error.js';
import type { SessionUser } from '../common/ports/session.port.js';
import { CurrentUser, SignedIn } from '../common/session.js';
import { Respond, ZodPipe } from '../common/validation.js';
import { idempotencyKey } from '../idempotency/index.js';
import { OwnedReports } from './owned-reports.js';
import { OwnerPhoneService } from './owner-phone.service.js';
import { ReportDraftsService } from './report-drafts.service.js';
import { ReportEditsService } from './report-edits.service.js';
import { ReportLifecycleService } from './report-lifecycle.service.js';
import { ReportPhotosService } from './report-photos.service.js';

const id = new ZodPipe(z.uuid());

/** The reports of the signed-in person. Nobody sees or touches another's. */
@Controller('v1/lost-reports')
@SignedIn()
export class LostReportsController {
  constructor(
    private readonly owned: OwnedReports,
    private readonly drafts: ReportDraftsService,
    private readonly edits: ReportEditsService,
    private readonly lifecycle: ReportLifecycleService,
    private readonly photos: ReportPhotosService,
    private readonly phones: OwnerPhoneService,
  ) {}

  @Get()
  @Respond(z.array(ownerLostReportSchema))
  list(@CurrentUser() user: SessionUser): Promise<OwnerLostReport[]> {
    return this.owned.list(user.userId);
  }

  @Post()
  @Respond(ownerLostReportSchema)
  create(
    @CurrentUser() user: SessionUser,
    @Req() request: Request,
    @Body(new ZodPipe(createLostReportSchema)) body: CreateLostReport,
  ): Promise<OwnerLostReport> {
    return this.drafts.create(user.userId, idempotencyKey(request), body);
  }

  @Get(':id')
  @Respond(ownerLostReportSchema)
  get(@CurrentUser() user: SessionUser, @Param('id', id) reportId: string) {
    return this.owned.get(user.userId, reportId);
  }

  @Patch(':id')
  @Respond(updatedLostReportSchema)
  update(
    @CurrentUser() user: SessionUser,
    @Param('id', id) reportId: string,
    @Body(new ZodPipe(updateLostReportSchema)) body: UpdateLostReport,
  ): Promise<UpdatedLostReport> {
    return this.edits.update(user.userId, reportId, body);
  }

  @Delete(':id')
  @HttpCode(204)
  discard(@CurrentUser() user: SessionUser, @Param('id', id) reportId: string): Promise<void> {
    return this.drafts.discard(user.userId, reportId);
  }

  @Post(':id/update-animal')
  @HttpCode(200)
  @Respond(animalSchema)
  updateAnimal(
    @CurrentUser() user: SessionUser,
    @Param('id', id) reportId: string,
  ): Promise<AnimalDto> {
    return this.drafts.copyToAnimal(user.userId, reportId);
  }

  @Post(':id/publish')
  @HttpCode(200)
  @Respond(ownerLostReportSchema)
  publish(
    @CurrentUser() user: SessionUser,
    @Req() request: Request,
    @Param('id', id) reportId: string,
  ): Promise<OwnerLostReport> {
    return this.lifecycle.publish(request, user.userId, reportId, idempotencyKey(request));
  }

  @Post(':id/close')
  @HttpCode(200)
  @Respond(ownerLostReportSchema)
  close(
    @CurrentUser() user: SessionUser,
    @Param('id', id) reportId: string,
    @Body(new ZodPipe(closeLostReportSchema)) body: CloseLostReport,
  ): Promise<OwnerLostReport> {
    return this.lifecycle.close(user.userId, reportId, body);
  }

  @Put(':id/owner-phone')
  @HttpCode(204)
  setPhone(
    @CurrentUser() user: SessionUser,
    @Param('id', id) reportId: string,
    @Body(new ZodPipe(ownerPhoneSchema)) body: OwnerPhone,
  ): Promise<void> {
    return this.phones.set(user, reportId, body.phone);
  }

  @Get(':id/owner-phone')
  @RequireReauth()
  @Header('Cache-Control', 'no-store')
  @Respond(z.strictObject({ phone: z.string() }))
  getPhone(@CurrentUser() user: SessionUser, @Param('id', id) reportId: string) {
    return this.phones.get(user.userId, reportId);
  }

  @Delete(':id/owner-phone')
  @RequireReauth()
  @Respond(ownerPhoneRemovedSchema)
  removePhone(@CurrentUser() user: SessionUser, @Param('id', id) reportId: string) {
    return this.phones.remove(user.userId, reportId);
  }

  @Post(':id/photos')
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: PHOTO_MAX_BYTES, files: 1, fields: 2 } }),
  )
  @Respond(photoSchema)
  addPhoto(
    @CurrentUser() user: SessionUser,
    @Req() request: Request,
    @Param('id', id) reportId: string,
    @Body(new ZodPipe(photoUploadSchema)) body: z.output<typeof photoUploadSchema>,
    @UploadedFile() file?: { buffer: Buffer },
  ): Promise<PhotoDto> {
    if (!file) throw new AppError('VALIDATION_ERROR', 400, [{ field: 'file', code: 'required' }]);
    return this.photos.add(user.userId, reportId, idempotencyKey(request), {
      file: file.buffer,
      ...body,
    });
  }

  @Patch(':id/photos/:photoId')
  @Respond(photoSchema)
  updatePhoto(
    @CurrentUser() user: SessionUser,
    @Param('id', id) reportId: string,
    @Param('photoId', id) photoId: string,
    @Body(new ZodPipe(photoUpdateSchema)) body: PhotoUpdate,
  ): Promise<PhotoDto> {
    return this.photos.update(user.userId, reportId, photoId, body);
  }

  @Delete(':id/photos/:photoId')
  @HttpCode(204)
  deletePhoto(
    @CurrentUser() user: SessionUser,
    @Param('id', id) reportId: string,
    @Param('photoId', id) photoId: string,
  ): Promise<void> {
    return this.photos.delete(user.userId, reportId, photoId);
  }
}
