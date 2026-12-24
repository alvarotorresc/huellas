import { savedReportSchema, savedReportsQuerySchema } from '@huellas/shared';
import type { SavedReportDto, SavedReportsQuery } from '@huellas/shared';
import { Controller, Delete, Get, HttpCode, Param, Put, Query } from '@nestjs/common';
import type { Page } from '../common/page.js';
import type { SessionUser } from '../common/ports/session.port.js';
import { CurrentUser, SignedIn } from '../common/session.js';
import { RespondPage, ZodPipe } from '../common/validation.js';
import { SavedReportsService } from './saved-reports.service.js';

@Controller('v1/saved-reports')
@SignedIn()
export class SavedReportsController {
  constructor(private readonly saved: SavedReportsService) {}

  @Get()
  @RespondPage(savedReportSchema)
  list(
    @CurrentUser() user: SessionUser,
    @Query(new ZodPipe(savedReportsQuerySchema)) query: SavedReportsQuery,
  ): Promise<Page<SavedReportDto>> {
    return this.saved.list(user.userId, query);
  }

  @Put(':code')
  @HttpCode(204)
  save(@CurrentUser() user: SessionUser, @Param('code') code: string): Promise<void> {
    return this.saved.save(user.userId, code);
  }

  @Delete(':code')
  @HttpCode(204)
  remove(@CurrentUser() user: SessionUser, @Param('code') code: string): Promise<void> {
    return this.saved.remove(user.userId, code);
  }
}
