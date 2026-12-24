import { pipeline } from 'node:stream/promises';
import {
  accessedContactSchema,
  CASE_KINDS,
  caseDetailSchema,
  caseListQuerySchema,
  caseSummarySchema,
  contactAccessSchema,
  resolveCaseSchema,
  restoreCaseSchema,
  revealEntrySchema,
  revealQuerySchema,
} from '@huellas/shared';
import type {
  AccessedContact,
  CaseDetail,
  CaseKind,
  CaseListQuery,
  CaseSummary,
  ContactAccess,
  ResolveCase,
  RestoreCase,
  RevealEntry,
  RevealQuery,
} from '@huellas/shared';
import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import { AppError } from '../common/app-error.js';
import { NoStore } from '../common/no-store.js';
import type { Page } from '../common/page.js';
import { PHOTO_STORAGE } from '../common/ports/photo-storage.port.js';
import type { PhotoStorage } from '../common/ports/photo-storage.port.js';
import type { SessionUser } from '../common/ports/session.port.js';
import { CurrentUser, SignedIn } from '../common/session.js';
import { Respond, RespondPage, ZodPipe } from '../common/validation.js';
import { isPhotoVariant } from '../photos/disk-photo-storage.js';
import { CaseReading } from './case-reading.service.js';
import { CaseResolution } from './resolve.service.js';

const id = new ZodPipe(z.uuid());
const kind = new ZodPipe(z.enum(CASE_KINDS));

/** Behind the administrator guard: the path holds `admin`. */
@Controller('v1/admin')
@SignedIn()
@NoStore()
export class AdminCasesController {
  constructor(
    private readonly reading: CaseReading,
    private readonly resolution: CaseResolution,
    @Inject(PHOTO_STORAGE) private readonly storage: PhotoStorage,
  ) {}

  @Get('cases')
  @RespondPage(caseSummarySchema)
  list(
    @CurrentUser() admin: SessionUser,
    @Query(new ZodPipe(caseListQuerySchema)) query: CaseListQuery,
  ): Promise<Page<CaseSummary>> {
    return this.reading.list(admin.userId, query);
  }

  @Get('cases/:kind/:id')
  @Respond(caseDetailSchema)
  detail(
    @CurrentUser() admin: SessionUser,
    @Param('kind', kind) caseKind: CaseKind,
    @Param('id', id) caseId: string,
  ): Promise<CaseDetail> {
    return this.reading.detail(admin.userId, caseKind, caseId);
  }

  @Post('cases/:kind/:id/claim')
  @HttpCode(204)
  claim(
    @CurrentUser() admin: SessionUser,
    @Param('kind', kind) caseKind: CaseKind,
    @Param('id', id) caseId: string,
  ): Promise<void> {
    return this.resolution.claim(admin.userId, caseKind, caseId);
  }

  @Post('cases/:kind/:id/resolve')
  @HttpCode(204)
  resolve(
    @CurrentUser() admin: SessionUser,
    @Param('kind', kind) caseKind: CaseKind,
    @Param('id', id) caseId: string,
    @Body(new ZodPipe(resolveCaseSchema)) body: ResolveCase,
  ): Promise<void> {
    return this.resolution.resolve(admin.userId, caseKind, caseId, body);
  }

  @Post('cases/:kind/:id/restore')
  @HttpCode(204)
  restore(
    @CurrentUser() admin: SessionUser,
    @Param('kind', kind) caseKind: CaseKind,
    @Param('id', id) caseId: string,
    @Body(new ZodPipe(restoreCaseSchema)) { note }: RestoreCase,
  ): Promise<void> {
    return this.resolution.restore(admin.userId, caseKind, caseId, note);
  }

  @Post('sightings/:id/reopen')
  @HttpCode(204)
  reopen(
    @CurrentUser() admin: SessionUser,
    @Param('id', id) sightingId: string,
    @Body(new ZodPipe(restoreCaseSchema)) { note }: RestoreCase,
  ): Promise<void> {
    return this.resolution.reopenClaimed(admin.userId, sightingId, note);
  }

  @Get('reveals')
  @Respond(z.array(revealEntrySchema))
  reveals(
    @CurrentUser() admin: SessionUser,
    @Query(new ZodPipe(revealQuerySchema)) query: RevealQuery,
  ): Promise<RevealEntry[]> {
    return this.reading.reveals(admin.userId, query);
  }

  /** A `POST`, because reading a contact writes down that it was read. */
  @Post('sightings/:id/contact-access')
  @HttpCode(200)
  @Respond(accessedContactSchema)
  contact(
    @CurrentUser() admin: SessionUser,
    @Param('id', id) sightingId: string,
    @Body(new ZodPipe(contactAccessSchema)) { reason }: ContactAccess,
  ): Promise<AccessedContact> {
    return this.reading.contact(admin.userId, sightingId, reason);
  }

  @Get('photos/:photoId/:variant')
  async photo(
    @CurrentUser() admin: SessionUser,
    @Param('photoId', id) photoId: string,
    @Param('variant') variant: string,
    @Res() response: Response,
  ): Promise<void> {
    if (!isPhotoVariant(variant)) throw new AppError('NOT_FOUND', 404);
    const file = await this.storage.get(await this.reading.photo(admin.userId, photoId), variant);
    response.set({ 'Content-Type': 'image/webp', 'Cross-Origin-Resource-Policy': 'cross-origin' });
    await pipeline(file, response);
  }
}
